'use strict';

const utils = require('./utils');
const { setAuthCookie } = require('./authCookie');

// Issues the session (JWT cookie + stored token) after every sign-in factor has been verified.
async function issueLoginSession(res, user, password) {
    const loginToken = utils.tokenEncode({
        userId: String(user._id),
        email: user.email,
        username: user.username,
        password,
    });
    user.token = loginToken;
    user.updatedAt = new Date().toISOString();
    const savedUser = await user.save();
    setAuthCookie(res, loginToken);
    const safeUser = savedUser.toObject();
    for (const field of [
        'password',
        'resetPasswordToken',
        'resetPasswordExpires',
        'twoFactorSecret',
        'twoFactorPendingSecret',
        'twoFactorBackupCodes',
        'twoFactorLastUsedStep',
        'twoFactorFailedAttempts',
        'twoFactorLockedUntil',
    ]) {
        delete safeUser[field];
    }
    return safeUser;
}

module.exports = { issueLoginSession };
