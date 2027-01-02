'use strict';

// TOTP two-factor sign-in (RFC 6238, SHA-1, 6 digits, 30 s steps), compatible with Google Authenticator,
// Microsoft Authenticator, 1Password, Authy, etc. Implemented with node:crypto, no extra dependency.

const crypto = require('crypto');
const { encryptPayload, decryptPayload } = require('../common/tokenPayload');

const STEP_SECONDS = 30;
const DIGITS = 6;
const DRIFT_STEPS = 1;
const SECRET_BYTES = 20;
const BACKUP_CODE_COUNT = 10;
const BACKUP_CODE_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';
const CHALLENGE_TTL_MS = 5 * 60000;
const SECRET_CONTEXT = 'mirotalkwebrtc:totp-secret';
const CHALLENGE_CONTEXT = 'mirotalkwebrtc:2fa-challenge';
const BACKUP_CONTEXT = 'mirotalkwebrtc:2fa-backup-codes';
const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function key() {
    return process.env.JWT_KEY;
}

function base32Encode(buffer) {
    let bits = 0;
    let value = 0;
    let output = '';
    for (const byte of buffer) {
        value = (value << 8) | byte;
        bits += 8;
        while (bits >= 5) {
            output += BASE32[(value >>> (bits - 5)) & 31];
            bits -= 5;
        }
    }
    if (bits > 0) output += BASE32[(value << (5 - bits)) & 31];
    return output;
}

function base32Decode(text) {
    const clean = String(text)
        .toUpperCase()
        .replace(/[\s=-]/g, '');
    let bits = 0;
    let value = 0;
    const bytes = [];
    for (const char of clean) {
        const index = BASE32.indexOf(char);
        if (index < 0) throw new Error('Invalid base32 secret');
        value = (value << 5) | index;
        bits += 5;
        if (bits >= 8) {
            bytes.push((value >>> (bits - 8)) & 255);
            bits -= 8;
        }
    }
    return Buffer.from(bytes);
}

function generateSecret() {
    return base32Encode(crypto.randomBytes(SECRET_BYTES));
}

function currentStep(now = Date.now()) {
    return Math.floor(now / 1000 / STEP_SECONDS);
}

function totp(secret, step) {
    const counter = Buffer.alloc(8);
    counter.writeBigUInt64BE(BigInt(step));
    const hmac = crypto.createHmac('sha1', base32Decode(secret)).update(counter).digest();
    const offset = hmac[hmac.length - 1] & 15;
    const binary = hmac.readUInt32BE(offset) & 0x7fffffff;
    return String(binary % 10 ** DIGITS).padStart(DIGITS, '0');
}

function normalizeTotpCode(code) {
    const digits = String(code || '').replace(/\s/g, '');
    return new RegExp(`^\\d{${DIGITS}}$`).test(digits) ? digits : null;
}

// Returns the matched time step, or null. Steps at or before lastUsedStep are rejected so a code works once.
function verifyTotp(secret, code, lastUsedStep, now = Date.now()) {
    const digits = normalizeTotpCode(code);
    if (!digits || !secret) return null;
    const step = currentStep(now);
    for (let drift = -DRIFT_STEPS; drift <= DRIFT_STEPS; drift++) {
        const candidate = step + drift;
        if (Number.isInteger(lastUsedStep) && candidate <= lastUsedStep) continue;
        const expected = Buffer.from(totp(secret, candidate));
        if (crypto.timingSafeEqual(expected, Buffer.from(digits))) return candidate;
    }
    return null;
}

function otpauthUrl(secret, accountName, issuer) {
    const label = encodeURIComponent(`${issuer}:${accountName}`);
    const params = new URLSearchParams({ secret, issuer, algorithm: 'SHA1', digits: String(DIGITS) });
    params.set('period', String(STEP_SECONDS));
    return `otpauth://totp/${label}?${params}`;
}

function normalizeBackupCode(code) {
    const clean = String(code || '')
        .toLowerCase()
        .replace(/[\s-]/g, '');
    return /^[a-z0-9]{8}$/.test(clean) ? clean : null;
}

function hashBackupCode(code) {
    const normalized = normalizeBackupCode(code);
    if (!normalized) return null;
    const hmacKey = Buffer.from(crypto.hkdfSync('sha256', String(key()), '', BACKUP_CONTEXT, 32));
    return crypto.createHmac('sha256', hmacKey).update(normalized).digest('hex');
}

// Returns { codes: ['abcd-efgh', ...], hashes: [...] }; only the hashes are stored.
function generateBackupCodes(count = BACKUP_CODE_COUNT) {
    const codes = [];
    while (codes.length < count) {
        let code = '';
        for (let i = 0; i < 8; i++) code += BACKUP_CODE_ALPHABET[crypto.randomInt(BACKUP_CODE_ALPHABET.length)];
        const formatted = `${code.slice(0, 4)}-${code.slice(4)}`;
        if (!codes.includes(formatted)) codes.push(formatted);
    }
    return { codes, hashes: codes.map(hashBackupCode) };
}

function encryptSecret(secret) {
    return encryptPayload(secret, key(), SECRET_CONTEXT);
}

function decryptSecret(value) {
    return decryptPayload(value, key(), SECRET_CONTEXT);
}

// Short-lived, encrypted proof that the password step succeeded. sessionVersion ends it when the password changes;
// admin tells that the admin credentials of .env were used, as the password is not kept.
function createChallenge({ userId, sessionVersion, admin = false, setup = false }) {
    return encryptPayload(
        JSON.stringify({
            u: String(userId),
            v: Number(sessionVersion) || 0,
            a: !!admin,
            s: !!setup,
            e: Date.now() + CHALLENGE_TTL_MS,
        }),
        key(),
        CHALLENGE_CONTEXT
    );
}

function readChallenge(challenge) {
    try {
        const payload = JSON.parse(decryptPayload(String(challenge || ''), key(), CHALLENGE_CONTEXT));
        if (!payload.u || !Number.isInteger(payload.v) || !(payload.e > Date.now())) return null;
        return { userId: payload.u, sessionVersion: payload.v, admin: payload.a === true, setup: payload.s === true };
    } catch (_) {
        return null;
    }
}

module.exports = {
    STEP_SECONDS,
    base32Encode,
    base32Decode,
    generateSecret,
    currentStep,
    totp,
    verifyTotp,
    otpauthUrl,
    normalizeTotpCode,
    hashBackupCode,
    generateBackupCodes,
    encryptSecret,
    decryptSecret,
    createChallenge,
    readChallenge,
};
