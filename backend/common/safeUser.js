'use strict';

const PRIVATE_FIELDS = [
    'password',
    'token',
    'resetPasswordToken',
    'resetPasswordExpires',
    'sessionVersion',
    'revokedSessions',
    'twoFactorSecret',
    'twoFactorPendingSecret',
    'twoFactorBackupCodes',
    'twoFactorLastUsedStep',
    'twoFactorFailedAttempts',
    'twoFactorLockedUntil',
];

// Plain copy of a user document without credentials or session data, safe to send to the browser.
function toSafeUser(user) {
    if (!user) return user;
    const safeUser = typeof user.toObject === 'function' ? user.toObject() : { ...user };
    for (const field of PRIVATE_FIELDS) delete safeUser[field];
    return safeUser;
}

module.exports = { toSafeUser };
