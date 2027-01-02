'use strict';

const utils = require('../common/utils');
const logs = require('../common/logs');
const { isOidcEnabled } = require('./oidc');
const User = require('../models/users');
const { getAuthToken, isForeignWrite } = require('../common/authCookie');
const { resolveTokenUser } = require('./auth');
const { getVerifiedEmail, EMAIL_NOT_VERIFIED_RESPONSE } = require('../common/oidcIdentity');

const log = new logs('Admin');

const ADMIN_EMAIL = process.env.ADMIN_EMAIL;
const ADMIN_USERNAME = process.env.ADMIN_USERNAME;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;

const admin = async (req, res, next) => {
    // OIDC authentication: check session first when enabled
    if (isOidcEnabled() && req.oidc && req.oidc.isAuthenticated() && !isForeignWrite(req)) {
        try {
            const oidcUser = req.oidc.user;
            const email = getVerifiedEmail(oidcUser);
            if (!email) return res.status(403).json(EMAIL_NOT_VERIFIED_RESPONSE);
            const username = oidcUser.nickname || oidcUser.name || email.split('@')[0];

            const dbUser = await User.findOne({ email }).select('role username active').lean();
            if (dbUser && !dbUser.active) return res.status(403).json({ message: 'Account is inactive' });
            const isAdmin =
                (email === ADMIN_EMAIL && (username === ADMIN_USERNAME || dbUser?.username === ADMIN_USERNAME)) ||
                dbUser?.role === 'admin';

            if (isAdmin) {
                req.user = {
                    email: email,
                    username: dbUser?.username || username,
                    password: ADMIN_PASSWORD,
                };
                return next();
            }

            log.debug('NOT ADMIN (OIDC)', { email, username });
            return res.status(201).json({ message: "You don't have admin privileges for this request!" });
        } catch (err) {
            log.error('OIDC admin check error', err);
            return res.status(401).json({ message: 'Authentication error' });
        }
    }

    // JWT token authentication (standard mode)
    const token = getAuthToken(req);

    if (!token) {
        return res.status(404).json({ message: 'Token not found' });
    }

    try {
        const { decoded, dbUser } = await resolveTokenUser(token);
        const { email, username } = dbUser;

        if (await utils.isAdmin(email, username)) {
            req.user = { ...decoded, userId: String(dbUser._id), email, username };
            return next();
        }

        log.debug('NOT ADMIN', { email, username });
        return res.status(201).json({ message: "You don't have admin privileges for this request!" });
    } catch (err) {
        return res.status(401).json({ message: 'Token invalid or expired' });
    }
};

module.exports = admin;
