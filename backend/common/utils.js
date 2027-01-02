'use strict';

const { encryptPayload, decryptPayload } = require('./tokenPayload');
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const User = require('../models/users');

const JWT_KEY = process.env.JWT_KEY;
const JWT_EXP = process.env.JWT_EXP;

const ADMIN_EMAIL = process.env.ADMIN_EMAIL;
const ADMIN_USERNAME = process.env.ADMIN_USERNAME;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;

const DEMO_EMAIL = process.env.USER_DEMO_EMAIL;

// What a token may be used for, so an emailed confirmation link can never act as a session (or the reverse).
const TOKEN_PURPOSE = { session: 'session', confirmation: 'confirmation' };

const lowerCase = new RegExp('[a-z]');
const upperCase = new RegExp('[A-Z]');
const numbers = new RegExp('[0-9]');
// Any character that is not an ASCII letter or digit counts as a symbol (password managers use many).
const specialCharacter = /[^A-Za-z0-9]/;
const PASSWORD_MIN_LENGTH = 6;
const PASSWORD_MAX_LENGTH = 64;
// bcrypt only hashes the first 72 bytes, so longer input would be silently ignored.
const PASSWORD_MAX_BYTES = 72;
const validEmailReg = new RegExp(
    /^(([^<>()[\]\\.,;:\s@\"]+(\.[^<>()[\]\\.,;:\s@\"]+)*)|(\"[^\"<>]+\"))@((\[[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\])|(([a-zA-Z\-0-9]+\.)+[a-zA-Z]{2,}))$/
);
const validNumberReg = new RegExp(/^\+?\d{1,3}[-.\s]?\(?\d{1,4}\)?[-.\s]?\d{1,4}[-.\s]?\d{1,9}$/);
const pathTraversal = new RegExp(/(\.\.(\/|\\))+/);
const alphanumeric = new RegExp(/^[A-Za-z0-9-_]+$/);
// Meeting title: letters, numbers, spaces and common punctuation. Max 80 chars.
const meetingTitle = new RegExp(/^[\p{L}\p{N} \-_.,:;!?'"()&\/]{1,80}$/u);
const miroTalkType = new RegExp(/^(SFU|P2P|C2C|BRO|CME|LK)$/);

// Constant-time string comparison, so credential checks do not leak how many leading characters matched.
function safeEqual(a, b) {
    if (typeof a !== 'string' || typeof b !== 'string') return false;
    const hash = (value) => crypto.createHash('sha256').update(value).digest();
    return crypto.timingSafeEqual(hash(a), hash(b));
}

// The admin credentials of .env, which give the admin role at sign-in.
function isEnvAdmin(email, username, password) {
    return safeEqual(email, ADMIN_EMAIL) && safeEqual(username, ADMIN_USERNAME) && safeEqual(password, ADMIN_PASSWORD);
}

// Sessions have no password, so they are checked by the role in the database.
async function isAdmin(email, username, password) {
    if (isEnvAdmin(email, username, password)) return true;
    // A deactivated admin must lose admin rights at once, not when the token expires.
    const user = await User.findOne({ email, username, active: true }).select('role').lean();
    return user?.role === 'admin';
}

// Matched by email only: the username and password could otherwise be changed to escape the demo restrictions.
function isDemo(email) {
    if (typeof email !== 'string' || !DEMO_EMAIL) return false;
    return safeEqual(email.trim().toLowerCase(), DEMO_EMAIL.trim().toLowerCase());
}

function tokenEncode(token) {
    if (!token) return '';

    const {
        userId,
        username = 'username',
        email = 'email',
        passwordHash,
        admin,
        termsAcceptedAt,
        termsVersion,
        privacyPolicyVersion,
        purpose = TOKEN_PURPOSE.session,
        sessionId,
        sessionVersion,
    } = token;

    // Constructing payload: never put a password here, it could be read with JWT_KEY
    const payload = {
        username: String(username),
        email: String(email),
        purpose: String(purpose),
    };
    if (passwordHash) payload.passwordHash = String(passwordHash);
    if (admin) payload.admin = true;
    if (sessionId) payload.sessionId = String(sessionId);
    if (sessionVersion) payload.sessionVersion = Number(sessionVersion);
    if (userId) payload.userId = String(userId);
    if (termsAcceptedAt) payload.termsAcceptedAt = new Date(termsAcceptedAt).toISOString();
    if (termsVersion) payload.termsVersion = String(termsVersion);
    if (privacyPolicyVersion) payload.privacyPolicyVersion = String(privacyPolicyVersion);

    // Encrypt payload (AES-256-GCM)
    const payloadString = JSON.stringify(payload);
    const encryptedPayload = encryptPayload(payloadString, JWT_KEY);

    // Constructing JWT token
    const jwtToken = jwt.sign({ data: encryptedPayload }, JWT_KEY, { expiresIn: JWT_EXP });

    return jwtToken;
}

// Throws when the token is invalid, expired or was issued for another purpose.
function tokenDecode(jwtToken, purpose = TOKEN_PURPOSE.session) {
    if (!jwtToken) return null;

    // Verify and decode the JWT token
    const decodedToken = jwt.verify(jwtToken, JWT_KEY);
    if (!decodedToken || !decodedToken.data) {
        throw new Error('Invalid token');
    }

    // Decrypt the payload (AES-256-GCM)
    const decryptedPayload = decryptPayload(decodedToken.data, JWT_KEY);

    // Parse the decrypted payload as JSON
    const payload = JSON.parse(decryptedPayload);

    if (payload.purpose !== purpose) throw new jwt.JsonWebTokenError('Invalid token purpose');

    return payload;
}

// Expiry of an already verified token.
function tokenExpiresAt(jwtToken) {
    const { exp } = jwt.decode(jwtToken) || {};
    return exp ? new Date(exp * 1000) : null;
}

function isValidUsername(username) {
    if (username.length > 20) {
        return '⚠️ The maximum number of username characters must be 20';
    }
    return true;
}

function isValidEmail(email) {
    if (!email.match(validEmailReg)) {
        return '⚠️ The Email field seems not valid!';
    }
    return true;
}

function isValidPhoneNumber(phone) {
    if (!phone.match(validNumberReg)) {
        return '⚠️ The Phone number field seems not valid! The number format must be [prefix][number] ex. 👉 +14845691464';
    }
    return true;
}

function isValidPassword(password) {
    if (password.length < PASSWORD_MIN_LENGTH) {
        return `⚠️ The minimum number of password characters must be ${PASSWORD_MIN_LENGTH}`;
    }
    if (password.length > PASSWORD_MAX_LENGTH || Buffer.byteLength(password, 'utf8') > PASSWORD_MAX_BYTES) {
        return `⚠️ The maximum number of password characters must be ${PASSWORD_MAX_LENGTH}`;
    }
    if (
        !password.match(lowerCase) ||
        !password.match(upperCase) ||
        !password.match(numbers) ||
        !password.match(specialCharacter)
    ) {
        return '⚠️ The password must contain lowercase and uppercase letters, a number and a symbol ex. 👉 Test@123';
    }
    return true;
}

function isValidRoom(room) {
    if (room.match(pathTraversal)) {
        return '⚠️ The room name is not valid!';
    }
    return true;
}

function isValidTag(tag) {
    if (typeof tag !== 'string' || !tag.trim() || !meetingTitle.test(tag)) {
        return '⚠️ Meeting title contains invalid characters. Allowed: letters, numbers, spaces and . , : ; ! ? \' " ( ) & / - _ (max 80 chars).';
    }
    return true;
}

function isValidType(type) {
    if (!type.match(miroTalkType)) {
        return '⚠️ Type must be one of SFU/P2P/C2C/BRO/CME/LK!';
    }
    return true;
}

module.exports = {
    isAdmin,
    isEnvAdmin,
    isDemo,
    tokenEncode,
    tokenDecode,
    tokenExpiresAt,
    TOKEN_PURPOSE,
    isValidUsername,
    isValidEmail,
    isValidPhoneNumber,
    isValidPassword,
    isValidRoom,
    isValidTag,
    isValidType,
};
