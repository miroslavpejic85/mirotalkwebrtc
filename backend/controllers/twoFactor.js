'use strict';

const bcrypt = require('bcryptjs');
const User = require('../models/users');
const twoFactor = require('../lib/twoFactor');
const utils = require('../common/utils');
const { issueLoginSession, revokeAllSessions } = require('../common/loginSession');
const { isOidcEnabled } = require('../middleware/oidc');
const config = require('../config');
const logs = require('../common/logs');

const log = new logs('Controllers-twoFactor');

const MAX_FAILED_CODES = 5;
const LOCK_MINUTES = 15;
const PRIVATE_FIELDS =
    '+twoFactorSecret +twoFactorPendingSecret +twoFactorBackupCodes +twoFactorLastUsedStep +twoFactorFailedAttempts +twoFactorLockedUntil';
const CLEARED_FIELDS = {
    twoFactorSecret: 1,
    twoFactorPendingSecret: 1,
    twoFactorBackupCodes: 1,
    twoFactorLastUsedStep: 1,
    twoFactorFailedAttempts: 1,
    twoFactorLockedUntil: 1,
    twoFactorEnabledAt: 1,
};

function adminRequiresTwoFactor() {
    return process.env.ADMIN_REQUIRE_2FA === 'true';
}

function issuer() {
    return config?.App?.Name || 'MiroTalk WEB';
}

// The shared demo account must never be locked behind one visitor's authenticator.
function isDemoAccount(user) {
    return (
        process.env.USER_DEMO_MODE === 'true' &&
        user.email === process.env.USER_DEMO_EMAIL &&
        user.username === process.env.USER_DEMO_USERNAME
    );
}

async function isAdminAccount(user, password) {
    return user.role === 'admin' || (await utils.isAdmin(user.email, user.username, password));
}

function lockMessage(lockedUntil) {
    const minutes = Math.max(1, Math.ceil((new Date(lockedUntil).getTime() - Date.now()) / 60000));
    return `Too many invalid codes. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`;
}

function isLocked(user) {
    return user.twoFactorLockedUntil && new Date(user.twoFactorLockedUntil).getTime() > Date.now();
}

// Counts the attempt before the code is checked, so parallel requests cannot share one free try.
// The last allowed attempt locks the account up front; a correct code clears the lock again.
async function reserveAttempt(user) {
    const now = new Date();
    const unlocked = { _id: user._id, twoFactorLockedUntil: { $not: { $gt: now } } };
    const counted = await User.updateOne(
        { ...unlocked, twoFactorFailedAttempts: { $not: { $gte: MAX_FAILED_CODES - 1 } } },
        { $inc: { twoFactorFailedAttempts: 1 }, $unset: { twoFactorLockedUntil: 1 } }
    );
    if (counted.modifiedCount === 1) return true;
    const lockedUntil = new Date(now.getTime() + LOCK_MINUTES * 60000);
    const last = await User.updateOne(
        { ...unlocked, twoFactorFailedAttempts: { $gte: MAX_FAILED_CODES - 1 } },
        { $set: { twoFactorLockedUntil: lockedUntil }, $unset: { twoFactorFailedAttempts: 1 } }
    );
    user.twoFactorLockedUntil = lockedUntil;
    return last.modifiedCount === 1;
}

async function clearFailures(user) {
    user.twoFactorFailedAttempts = undefined;
    user.twoFactorLockedUntil = undefined;
    await User.updateOne({ _id: user._id }, { $unset: { twoFactorFailedAttempts: 1, twoFactorLockedUntil: 1 } });
}

// Accepts an authenticator code (each time step only once) or an unused backup code (consumed).
// Updates are conditional so two concurrent requests cannot both use the same code.
async function verifySecondFactor(user, code, secret = user.twoFactorSecret) {
    if (isLocked(user) || !(await reserveAttempt(user))) return { locked: true };
    if (secret) {
        let plainSecret = null;
        try {
            plainSecret = twoFactor.decryptSecret(secret);
        } catch (error) {
            log.error('Two-factor secret cannot be decrypted (JWT_KEY changed?)', { userId: String(user._id) });
        }
        const lastUsedStep = Number.isInteger(user.twoFactorLastUsedStep) ? user.twoFactorLastUsedStep : undefined;
        const step = plainSecret ? twoFactor.verifyTotp(plainSecret, code, lastUsedStep) : null;
        if (step !== null) {
            const result = await User.updateOne(
                {
                    _id: user._id,
                    $or: [{ twoFactorLastUsedStep: { $exists: false } }, { twoFactorLastUsedStep: { $lt: step } }],
                },
                { $set: { twoFactorLastUsedStep: step } }
            );
            if (result.modifiedCount === 1) {
                user.twoFactorLastUsedStep = step;
                await clearFailures(user);
                return { ok: true, step };
            }
        }
    }
    const hash = twoFactor.hashBackupCode(code);
    if (hash && secret === user.twoFactorSecret && (user.twoFactorBackupCodes || []).includes(hash)) {
        const result = await User.updateOne(
            { _id: user._id, twoFactorBackupCodes: hash },
            { $pull: { twoFactorBackupCodes: hash } }
        );
        if (result.modifiedCount === 1) {
            user.twoFactorBackupCodes = user.twoFactorBackupCodes.filter((item) => item !== hash);
            await clearFailures(user);
            return { ok: true, usedBackupCode: true };
        }
    }
    log.warn('Invalid two-factor code', { userId: String(user._id) });
    return { ok: false };
}

function respondInvalid(res, result, user) {
    if (result.locked)
        return res.status(429).json({ code: 'TWO_FACTOR_LOCKED', message: lockMessage(user.twoFactorLockedUntil) });
    return res.status(401).json({ code: 'TWO_FACTOR_INVALID', message: 'Invalid verification code' });
}

async function startSetup(user) {
    const secret = twoFactor.generateSecret();
    await User.updateOne({ _id: user._id }, { $set: { twoFactorPendingSecret: twoFactor.encryptSecret(secret) } });
    return { secret, otpauthUrl: twoFactor.otpauthUrl(secret, user.email, issuer()) };
}

function enableFields(user, step) {
    const { codes, hashes } = twoFactor.generateBackupCodes();
    user.twoFactorSecret = user.twoFactorPendingSecret;
    user.twoFactorPendingSecret = undefined;
    user.twoFactorEnabled = true;
    user.twoFactorEnabledAt = new Date();
    user.twoFactorLastUsedStep = step;
    user.twoFactorBackupCodes = hashes;
    return codes;
}

// Called by userLogin after the password matched. Returns null when no second step is needed,
// otherwise the response body that replaces the session.
async function loginGate(user, password) {
    if (user.twoFactorEnabled) {
        return { twoFactorRequired: true, challenge: twoFactor.createChallenge({ userId: user._id, password }) };
    }
    if (adminRequiresTwoFactor() && !isDemoAccount(user) && (await isAdminAccount(user, password))) {
        return {
            twoFactorSetupRequired: true,
            challenge: twoFactor.createChallenge({ userId: user._id, password, setup: true }),
            ...(await startSetup(user)),
        };
    }
    return null;
}

async function verifyLogin(req, res) {
    try {
        const challenge = twoFactor.readChallenge(req.body?.challenge);
        const expired = { code: 'TWO_FACTOR_EXPIRED', message: 'Your sign-in expired. Please sign in again.' };
        if (!challenge) return res.status(401).json(expired);
        const user = await User.findById(challenge.userId).select(PRIVATE_FIELDS);
        if (!user || !user.active || !(await bcrypt.compare(challenge.password, user.password))) {
            return res.status(401).json(expired);
        }

        let backupCodes;
        if (challenge.setup) {
            if (user.twoFactorEnabled || !user.twoFactorPendingSecret) return res.status(401).json(expired);
            const result = await verifySecondFactor(user, req.body?.code, user.twoFactorPendingSecret);
            if (!result.ok) return respondInvalid(res, result, user);
            backupCodes = enableFields(user, result.step);
            revokeAllSessions(user);
            log.info('Two-factor enabled during required admin setup', { userId: String(user._id) });
        } else {
            if (!user.twoFactorEnabled) return res.status(401).json(expired);
            const result = await verifySecondFactor(user, req.body?.code);
            if (!result.ok) return respondInvalid(res, result, user);
            if (result.usedBackupCode) log.info('Backup code used for sign-in', { userId: String(user._id) });
        }

        if ((await utils.isAdmin(user.email, user.username, challenge.password)) && user.role !== 'admin') {
            user.role = 'admin';
        }
        const safeUser = await issueLoginSession(res, user, challenge.password);
        return res.status(200).json({
            ...safeUser,
            ...(backupCodes ? { backupCodes } : {}),
            backupCodesRemaining: (user.twoFactorBackupCodes || []).length,
        });
    } catch (error) {
        log.error('Two-factor sign-in error', error);
        return res.status(400).json({ message: 'Unable to verify the code' });
    }
}

async function currentUser(req) {
    if (!req.user?.userId) return null;
    return User.findById(req.user.userId).select(PRIVATE_FIELDS);
}

function availability(user) {
    if (isOidcEnabled()) return 'Two-factor sign-in is managed by your identity provider.';
    if (isDemoAccount(user)) return 'Two-factor sign-in is not available for the shared demo account.';
    return null;
}

async function getStatus(req, res) {
    try {
        const user = await currentUser(req);
        if (!user) return res.status(403).json({ message: 'Access denied' });
        return res.status(200).json({
            enabled: !!user.twoFactorEnabled,
            enabledAt: user.twoFactorEnabledAt || null,
            backupCodesRemaining: (user.twoFactorBackupCodes || []).length,
            required: adminRequiresTwoFactor() && user.role === 'admin',
            available: !availability(user),
            unavailableReason: availability(user),
        });
    } catch (error) {
        log.error('Two-factor status error', error);
        return res.status(400).json({ message: 'Unable to load two-factor status' });
    }
}

async function setup(req, res) {
    try {
        const user = await currentUser(req);
        if (!user) return res.status(403).json({ message: 'Access denied' });
        const unavailable = availability(user);
        if (unavailable) return res.status(400).json({ message: unavailable });
        if (user.twoFactorEnabled) return res.status(409).json({ message: 'Two-factor sign-in is already enabled' });
        if (typeof req.body?.password !== 'string' || !(await bcrypt.compare(req.body.password, user.password))) {
            return res.status(401).json({ code: 'INVALID_PASSWORD', message: 'Current password is incorrect' });
        }
        return res.status(200).json(await startSetup(user));
    } catch (error) {
        log.error('Two-factor setup error', error);
        return res.status(400).json({ message: 'Unable to start two-factor setup' });
    }
}

async function enable(req, res) {
    try {
        const user = await currentUser(req);
        if (!user) return res.status(403).json({ message: 'Access denied' });
        if (user.twoFactorEnabled) return res.status(409).json({ message: 'Two-factor sign-in is already enabled' });
        if (!user.twoFactorPendingSecret) return res.status(400).json({ message: 'Start the setup again' });
        const result = await verifySecondFactor(user, req.body?.code, user.twoFactorPendingSecret);
        if (!result.ok) return respondInvalid(res, result, user);
        const backupCodes = enableFields(user, result.step);
        // Sessions opened with the password alone end here; the current one continues with a new token.
        revokeAllSessions(user);
        const { token } = await issueLoginSession(res, user, req.user.password);
        log.info('Two-factor enabled', { userId: String(user._id) });
        return res.status(200).json({ enabled: true, backupCodes, token });
    } catch (error) {
        log.error('Two-factor enable error', error);
        return res.status(400).json({ message: 'Unable to enable two-factor sign-in' });
    }
}

async function disable(req, res) {
    try {
        const user = await currentUser(req);
        if (!user) return res.status(403).json({ message: 'Access denied' });
        if (!user.twoFactorEnabled) return res.status(400).json({ message: 'Two-factor sign-in is not enabled' });
        if (adminRequiresTwoFactor() && user.role === 'admin') {
            return res.status(403).json({ message: 'Two-factor sign-in is required for admin accounts' });
        }
        if (typeof req.body?.password !== 'string' || !(await bcrypt.compare(req.body.password, user.password))) {
            return res.status(401).json({ code: 'INVALID_PASSWORD', message: 'Current password is incorrect' });
        }
        const result = await verifySecondFactor(user, req.body?.code);
        if (!result.ok) return respondInvalid(res, result, user);
        await User.updateOne({ _id: user._id }, { $set: { twoFactorEnabled: false }, $unset: CLEARED_FIELDS });
        log.info('Two-factor disabled', { userId: String(user._id) });
        return res.status(200).json({ enabled: false });
    } catch (error) {
        log.error('Two-factor disable error', error);
        return res.status(400).json({ message: 'Unable to disable two-factor sign-in' });
    }
}

async function regenerateBackupCodes(req, res) {
    try {
        const user = await currentUser(req);
        if (!user) return res.status(403).json({ message: 'Access denied' });
        if (!user.twoFactorEnabled) return res.status(400).json({ message: 'Two-factor sign-in is not enabled' });
        const result = await verifySecondFactor(user, req.body?.code);
        if (!result.ok) return respondInvalid(res, result, user);
        const { codes, hashes } = twoFactor.generateBackupCodes();
        await User.updateOne({ _id: user._id }, { $set: { twoFactorBackupCodes: hashes } });
        log.info('Two-factor backup codes regenerated', { userId: String(user._id) });
        return res.status(200).json({ backupCodes: codes });
    } catch (error) {
        log.error('Two-factor backup codes error', error);
        return res.status(400).json({ message: 'Unable to create new backup codes' });
    }
}

// Admin recovery for users who lost both their authenticator and backup codes.
async function adminReset(req, res) {
    try {
        const target = await User.findById(req.params.id).select('_id email twoFactorEnabled');
        if (!target) return res.status(404).json({ message: 'User not found' });
        if (target.email === req.user?.email) {
            return res.status(400).json({ message: 'Use Account > Two-factor sign-in to manage your own account' });
        }
        await User.updateOne({ _id: target._id }, { $set: { twoFactorEnabled: false }, $unset: CLEARED_FIELDS });
        log.info('Two-factor reset by admin', { userId: String(target._id), admin: req.user?.email });
        return res.status(200).json({ message: 'Two-factor sign-in reset' });
    } catch (error) {
        log.error('Two-factor admin reset error', error);
        return res.status(400).json({ message: 'Unable to reset two-factor sign-in' });
    }
}

module.exports = {
    loginGate,
    verifyLogin,
    getStatus,
    setup,
    enable,
    disable,
    regenerateBackupCodes,
    adminReset,
};
