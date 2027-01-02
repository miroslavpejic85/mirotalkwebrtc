'use strict';

const crypto = require('crypto');
const jwt = require('jsonwebtoken');

// Stands in for the user's password in MiroTalk SFU tokens. SFU never checks it: it sends it back to /user/isAuth.
// SFU refuses passwords over 36 characters, so this is a short signature instead of a JWT.
const CONTEXT = 'mirotalkwebrtc:sfu-pass';
const FORMAT = /^sfu_([0-9a-z]{6,7})_([\w-]{22})$/;

function sign(user, expires) {
    const key = Buffer.from(crypto.hkdfSync('sha256', String(process.env.JWT_KEY), '', CONTEXT, 32));
    // sessionVersion ends the pass when the password changes, like every session.
    const data = [String(user._id), Number(user.sessionVersion) || 0, expires].join('|');
    return crypto.createHmac('sha256', key).update(data).digest('base64url').slice(0, 22);
}

// Valid as long as the SFU token, which also lasts JWT_EXP.
function createSfuPass(user) {
    const { exp } = jwt.decode(jwt.sign({}, 'expiry only', { expiresIn: process.env.JWT_EXP }));
    const expires = exp.toString(36);
    return `sfu_${expires}_${sign(user, expires)}`;
}

function isValidSfuPass(user, pass) {
    const [, expires, signature] = String(pass).match(FORMAT) || [];
    if (!signature || parseInt(expires, 36) * 1000 <= Date.now()) return false;
    return crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(sign(user, expires)));
}

module.exports = { createSfuPass, isValidSfuPass };
