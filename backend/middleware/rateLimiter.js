'use strict';

const { rateLimit, ipKeyGenerator } = require('express-rate-limit');
const { mailboxKey } = require('../common/emailUtils');

const USER_MAX_LOGIN_ATTEMPTS = Number(process.env.USER_MAX_LOGIN_ATTEMPTS) || 5;
const USER_MIN_LOGIN_BLOCK_TIME = Number(process.env.USER_MIN_LOGIN_BLOCK_TIME) || 15; // minutes

// Resolved by Express from the TRUST_PROXY setting, so a client cannot pick its own address with X-Forwarded-For.
const clientIp = (req) => ipKeyGenerator(req.ip || req.socket?.remoteAddress || 'unknown');

const normalizeKey = (value) => (typeof value === 'string' ? value.trim().toLowerCase() : '');

const loginAccount = (req) => normalizeKey(req.body?.email) || normalizeKey(req.body?.username);

const failedLoginLimiter = (max, keyGenerator) =>
    rateLimit({
        windowMs: USER_MIN_LOGIN_BLOCK_TIME * 60 * 1000,
        max,
        message: 'Too many login attempts, please try again later.',
        keyGenerator,
        // Only count failed logins toward the limit so legitimate users repeatedly
        // signing in (or refreshing the dashboard) don't get locked out by their
        // own success.
        skipSuccessfulRequests: true,
        validate: false,
    });

// The strict limit is per address and account, so a stranger's failures do not lock the owner out.
// The wider ones slow down guessing one account from many addresses, or many accounts from one address.
const loginLimiter = [
    failedLoginLimiter(USER_MAX_LOGIN_ATTEMPTS, (req) => `${clientIp(req)}|${loginAccount(req)}`),
    failedLoginLimiter(USER_MAX_LOGIN_ATTEMPTS * 10, clientIp),
    failedLoginLimiter(USER_MAX_LOGIN_ATTEMPTS * 20, (req) => loginAccount(req) || clientIp(req)),
];

// Two-factor code checks: failures answer 401/429, so only wrong codes count toward the limit.
const twoFactorLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 10,
    message: { code: 'TWO_FACTOR_RATE_LIMIT', message: 'Too many verification attempts, please try again later.' },
    keyGenerator: clientIp,
    skipSuccessfulRequests: true,
    validate: false,
});

const resetLimiter = (max, keyGenerator) =>
    rateLimit({
        windowMs: 60 * 60 * 1000, // 1 hour
        max,
        message: 'Too many password reset requests, please try again later.',
        keyGenerator,
        validate: false,
    });

// The address limit comes first, so a blocked address cannot use up the requests of other people's emails.
const passwordResetLimiter = [
    resetLimiter(20, clientIp),
    resetLimiter(5, (req) => normalizeKey(req.body?.email) || clientIp(req)),
];

const registrationLimiter = rateLimit({
    windowMs: 60 * 60 * 1000, // 1 hour
    max: 10,
    message: 'Too many registration attempts, please try again later.',
    keyGenerator: clientIp,
    validate: false,
});

const roomInvitationLimiter = rateLimit({
    windowMs: Number(process.env.EMAIL_INVITATION_RATE_WINDOW_MS) || 60 * 60 * 1000,
    max: Number(process.env.EMAIL_INVITATION_RATE_MAX) || 20,
    message: 'Too many invitation requests, please try again later.',
    // Prefer the authenticated user's identity (set by the `auth` middleware) so the limit
    // travels with the user across IPs; fall back to client IP for unauthenticated edge cases.
    keyGenerator: (req) => req.user?.email || req.user?.username || clientIp(req),
    validate: false,
});

// Room edits that email the attendees. Other edits do not count (see roomUpdate).
const roomUpdateLimiter = rateLimit({
    windowMs: Number(process.env.EMAIL_INVITATION_RATE_WINDOW_MS) || 60 * 60 * 1000,
    max: Number(process.env.EMAIL_INVITATION_RATE_MAX) || 20,
    message: { message: 'Too many meeting updates sent to attendees, please try again later.' },
    keyGenerator: (req) => req.user?.email || req.user?.username || clientIp(req),
    skipFailedRequests: true,
    requestWasSuccessful: (req, res) => res.locals.attendeesNotified === true,
    validate: false,
});

const smsLimiter = rateLimit({
    windowMs: 24 * 60 * 60 * 1000,
    max: Number(process.env.SMS_DAILY_CAP_PER_USER) || 20,
    message: { message: 'Daily SMS limit reached, please try again tomorrow.' },
    keyGenerator: (req) => req.user?.email || req.user?.username || clientIp(req),
    validate: false,
});

const publicBookingLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 120,
    message: 'Too many booking requests, please try again later.',
    keyGenerator: clientIp,
    validate: false,
});

// Each booking emails the guest address, which anyone can type: limit how often one mailbox can receive them.
const guestBookingLimiter = rateLimit({
    windowMs: 24 * 60 * 60 * 1000,
    max: Number(process.env.BOOKING_DAILY_CAP_PER_GUEST) || 5,
    message: { message: 'Too many bookings for this email address today, please try again tomorrow.' },
    keyGenerator: (req) => mailboxKey(req.body?.email) || clientIp(req),
    skipFailedRequests: true,
    validate: false,
});

// Same for event registrations, which also email the address.
const guestRegistrationLimiter = rateLimit({
    windowMs: 24 * 60 * 60 * 1000,
    max: Number(process.env.BOOKING_DAILY_CAP_PER_GUEST) || 5,
    message: { message: 'Too many registrations for this email address today, please try again tomorrow.' },
    keyGenerator: (req) => mailboxKey(req.body?.email) || clientIp(req),
    skipFailedRequests: true,
    validate: false,
});

// Each test makes the server send a request to an address chosen by the user.
const webhookTestLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 20,
    message: { message: 'Too many webhook tests, please try again later.' },
    keyGenerator: (req) => req.user?.email || req.user?.username || clientIp(req),
    validate: false,
});

module.exports = {
    guestBookingLimiter,
    guestRegistrationLimiter,
    loginLimiter,
    passwordResetLimiter,
    registrationLimiter,
    roomInvitationLimiter,
    roomUpdateLimiter,
    smsLimiter,
    publicBookingLimiter,
    twoFactorLimiter,
    webhookTestLimiter,
};
