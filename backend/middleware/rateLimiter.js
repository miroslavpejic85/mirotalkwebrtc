'use strict';

const { rateLimit } = require('express-rate-limit');

const USER_MAX_LOGIN_ATTEMPTS = Number(process.env.USER_MAX_LOGIN_ATTEMPTS) || 5;
const USER_MIN_LOGIN_BLOCK_TIME = Number(process.env.USER_MIN_LOGIN_BLOCK_TIME) || 15; // minutes

const ipKeyGenerator = (req) => {
    const forwardedFor = req.headers['x-forwarded-for'] || req.headers['X-Forwarded-For'] || '';
    return forwardedFor.split(',')[0].trim() || req.socket?.remoteAddress || req.ip;
};

const loginLimiter = rateLimit({
    windowMs: USER_MIN_LOGIN_BLOCK_TIME * 60 * 1000,
    max: USER_MAX_LOGIN_ATTEMPTS,
    message: 'Too many login attempts, please try again later.',
    keyGenerator: (req) => req.body?.username || ipKeyGenerator(req),
    // Only count failed logins toward the limit so legitimate users repeatedly
    // signing in (or refreshing the dashboard) don't get locked out by their
    // own success.
    skipSuccessfulRequests: true,
    validate: false,
});

// Two-factor code checks: failures answer 401/429, so only wrong codes count toward the limit.
const twoFactorLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 10,
    message: { code: 'TWO_FACTOR_RATE_LIMIT', message: 'Too many verification attempts, please try again later.' },
    keyGenerator: ipKeyGenerator,
    skipSuccessfulRequests: true,
    validate: false,
});

const passwordResetLimiter = rateLimit({
    windowMs: 60 * 60 * 1000, // 1 hour
    max: 5,
    message: 'Too many password reset requests, please try again later.',
    keyGenerator: (req) => req.body?.email || ipKeyGenerator(req),
    validate: false,
});

const registrationLimiter = rateLimit({
    windowMs: 60 * 60 * 1000, // 1 hour
    max: 10,
    message: 'Too many registration attempts, please try again later.',
    keyGenerator: ipKeyGenerator,
    validate: false,
});

const roomInvitationLimiter = rateLimit({
    windowMs: Number(process.env.EMAIL_INVITATION_RATE_WINDOW_MS) || 60 * 60 * 1000,
    max: Number(process.env.EMAIL_INVITATION_RATE_MAX) || 20,
    message: 'Too many invitation requests, please try again later.',
    // Prefer the authenticated user's identity (set by the `auth` middleware) so the limit
    // travels with the user across IPs; fall back to client IP for unauthenticated edge cases.
    keyGenerator: (req) => req.user?.email || req.user?.username || ipKeyGenerator(req),
    validate: false,
});

const publicBookingLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 120,
    message: 'Too many booking requests, please try again later.',
    keyGenerator: ipKeyGenerator,
    validate: false,
});

module.exports = {
    loginLimiter,
    passwordResetLimiter,
    registrationLimiter,
    roomInvitationLimiter,
    publicBookingLimiter,
    twoFactorLimiter,
};
