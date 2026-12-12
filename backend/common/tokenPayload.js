'use strict';

const crypto = require('crypto');

// Authenticated encryption (AES-256-GCM) for the payload carried inside the auth JWT.
// The 32-byte key is derived with HKDF from JWT_KEY, so the encryption key is independent
// from the key that signs the JWT.

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12;
const TAG_LENGTH = 16;
const DEFAULT_CONTEXT = 'mirotalkwebrtc:token-payload';

// The context separates keys per use case, so a value encrypted for one purpose cannot be decrypted as another.
function deriveEncryptionKey(key, context = DEFAULT_CONTEXT) {
    return Buffer.from(crypto.hkdfSync('sha256', String(key), '', context, 32));
}

// Returns base64url(iv | tag | ciphertext)
function encryptPayload(plainText, key, context) {
    const iv = crypto.randomBytes(IV_LENGTH);
    const cipher = crypto.createCipheriv(ALGORITHM, deriveEncryptionKey(key, context), iv);
    const encrypted = Buffer.concat([cipher.update(String(plainText), 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return Buffer.concat([iv, tag, encrypted]).toString('base64url');
}

// Throws if the payload was not produced by encryptPayload with the same key (or was tampered with).
function decryptPayload(encoded, key, context) {
    const data = Buffer.from(String(encoded), 'base64url');
    if (data.length < IV_LENGTH + TAG_LENGTH) throw new Error('Invalid token payload');
    const iv = data.subarray(0, IV_LENGTH);
    const tag = data.subarray(IV_LENGTH, IV_LENGTH + TAG_LENGTH);
    const encrypted = data.subarray(IV_LENGTH + TAG_LENGTH);
    const decipher = crypto.createDecipheriv(ALGORITHM, deriveEncryptionKey(key, context), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8');
}

module.exports = { encryptPayload, decryptPayload };
