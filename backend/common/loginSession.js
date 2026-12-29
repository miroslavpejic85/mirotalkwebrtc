'use strict';

const crypto = require('crypto');
const User = require('../models/users');
const utils = require('./utils');
const { setAuthCookie } = require('./authCookie');
const { toSafeUser } = require('./safeUser');

const MAX_REVOKED_SESSIONS = 100;

function createSessionToken(user, password) {
    return utils.tokenEncode({
        userId: String(user._id),
        email: user.email,
        username: user.username,
        password,
        sessionId: crypto.randomUUID(),
        sessionVersion: user.sessionVersion,
    });
}

// Issues the session (JWT cookie) after every sign-in factor has been verified.
async function issueLoginSession(res, user, password) {
    const loginToken = createSessionToken(user, password);
    // Sessions are never stored: drop the copy that older versions kept in the database.
    user.token = undefined;
    user.updatedAt = new Date().toISOString();
    const savedUser = await user.save();
    setAuthCookie(res, loginToken);
    return { ...toSafeUser(savedUser), token: loginToken };
}

// Signs out every session of the user. The caller saves the document.
function revokeAllSessions(user) {
    user.sessionVersion = (Number(user.sessionVersion) || 0) + 1;
    user.revokedSessions = [];
}

function isSessionRevoked(user, decoded) {
    if ((Number(user.sessionVersion) || 0) !== (Number(decoded.sessionVersion) || 0)) return true;
    return !!decoded.sessionId && (user.revokedSessions || []).some((session) => session.id === decoded.sessionId);
}

// Signs out only the session behind this token, so other devices (and other demo visitors) stay signed in.
async function revokeSession(token) {
    let decoded;
    try {
        decoded = utils.tokenDecode(token);
    } catch (_) {
        return;
    }
    if (!decoded?.userId || !decoded.sessionId) return;
    const now = new Date();
    const expiresAt = utils.tokenExpiresAt(token) || now;
    await User.updateOne({ _id: decoded.userId }, { $pull: { revokedSessions: { expiresAt: { $lte: now } } } });
    await User.updateOne(
        { _id: decoded.userId, 'revokedSessions.id': { $ne: decoded.sessionId } },
        { $push: { revokedSessions: { $each: [{ id: decoded.sessionId, expiresAt }], $slice: -MAX_REVOKED_SESSIONS } } }
    );
}

module.exports = { createSessionToken, issueLoginSession, revokeAllSessions, isSessionRevoked, revokeSession };
