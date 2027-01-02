'use strict';

const utils = require('../common/utils');
const logs = require('../common/logs');
const { isOidcEnabled } = require('./oidc');
const User = require('../models/users');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const { getAuthToken, isForeignWrite } = require('../common/authCookie');
const { isSessionRevoked } = require('../common/loginSession');
const { getUsernameError } = require('../common/usernames');
const { getVerifiedEmail, EMAIL_NOT_VERIFIED_RESPONSE } = require('../common/oidcIdentity');

const log = new logs('Auth');

const ADMIN_EMAIL = process.env.ADMIN_EMAIL;
const ADMIN_USERNAME = process.env.ADMIN_USERNAME;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;

async function findOrCreateOidcUser(oidcUser) {
    const email = oidcUser.email;
    const username = oidcUser.nickname || oidcUser.name || email.split('@')[0];

    let user = await User.findOne({ email: email });
    if (user) {
        user.updatedAt = new Date().toISOString();
        await user.save();
        return user;
    }

    // Create new user from OIDC profile
    const randomPassword = crypto.randomBytes(32).toString('hex');
    const encryptedPassword = await bcrypt.hash(randomPassword, 10);
    const isUserAdmin = await utils.isAdmin(email, username, ADMIN_PASSWORD);

    // The provider chose the name, so the user cannot pick another one: make it unique instead of refusing the sign-in.
    const isTaken = await getUsernameError(username, email);
    const uniqueUsername = isTaken ? `${email.split('@')[0]}-${crypto.randomBytes(3).toString('hex')}` : username;

    const userData = new User({
        email: email,
        username: uniqueUsername,
        password: encryptedPassword,
        role: isUserAdmin ? 'admin' : 'guest',
        token: '',
        active: true,
        createdAt: new Date().toISOString(),
    });
    const savedUser = await userData.save();
    log.debug('OIDC user auto-provisioned', { email, username: uniqueUsername });
    return savedUser;
}

const auth = async (req, res, next) => {
    const requestPath = req.originalUrl || req.path;
    const isApiRequest = requestPath === '/api' || requestPath.startsWith('/api/');

    // OIDC authentication: check session first when enabled
    if (isOidcEnabled() && req.oidc && req.oidc.isAuthenticated() && !isForeignWrite(req)) {
        try {
            const oidcUser = req.oidc.user;
            if (!getVerifiedEmail(oidcUser)) {
                log.warn('OIDC sign-in refused: email not verified by the identity provider', { sub: oidcUser?.sub });
                return res.status(403).json(EMAIL_NOT_VERIFIED_RESPONSE);
            }
            const dbUser = await findOrCreateOidcUser(oidcUser);
            if (!dbUser.active) return res.status(403).json({ message: 'Account is inactive' });
            req.user = {
                userId: String(dbUser._id),
                email: dbUser.email,
                username: dbUser.username,
                password: ADMIN_EMAIL === dbUser.email && ADMIN_USERNAME === dbUser.username ? ADMIN_PASSWORD : '',
            };
            return next();
        } catch (err) {
            log.error('OIDC auth error', err);
            return res.status(500).json({ message: 'OIDC authentication error' });
        }
    }

    // JWT token authentication (standard mode, or API access in OIDC mode)
    const token = getAuthToken(req);

    if (!token) {
        if (!isApiRequest && req.accepts('html')) {
            return res.redirect('/');
        }
        return res.status(404).json({ message: 'Token not found' });
    }

    try {
        const { decoded, dbUser } = await resolveTokenUser(token);
        req.user = {
            ...decoded,
            userId: String(dbUser._id),
            email: dbUser.email,
            username: dbUser.username,
        };
    } catch (err) {
        if (!isApiRequest && req.accepts('html')) {
            return res.redirect('/');
        }
        return res.status(401).json({ message: 'Token invalid or expired' });
    }
    return next();
};

async function resolveTokenUser(token) {
    const parts = token.split(' ');
    if (parts.length === 2 && /^Bearer$/i.test(parts[0])) token = parts[1];

    // Tokens of older versions, valid until they expire, still carry the password: drop it.
    const { password, ...decoded } = utils.tokenDecode(token) || {};
    if (typeof decoded.email !== 'string' || typeof decoded.username !== 'string') {
        throw new Error('Invalid identity');
    }
    const identity = decoded.userId
        ? { _id: decoded.userId, active: true }
        : { email: decoded.email, username: decoded.username, active: true };
    const dbUser = await User.findOne(identity).select('_id email username sessionVersion revokedSessions');
    if (!dbUser) throw new Error('Account not found or inactive');
    if (isSessionRevoked(dbUser, decoded)) throw new Error('Session signed out');
    return { decoded, dbUser };
}

// Same check as `auth` without responding: returns the active account for a valid session, else null.
async function getSignedInUser(req) {
    const token = getAuthToken(req);
    if (!token) return null;
    try {
        return (await resolveTokenUser(token)).dbUser;
    } catch {
        return null;
    }
}

module.exports = auth;
module.exports.getSignedInUser = getSignedInUser;
module.exports.resolveTokenUser = resolveTokenUser;
