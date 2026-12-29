'use strict';

const utils = require('../common/utils');
const logs = require('../common/logs');
const config = require('../config');
const User = require('../models/users');

const log = new logs('SaaS');

const SAAS_ENABLED = config.SAAS.enabled;
const PLANS = ['monthly', 'yearly', 'lifetime'];

const USER_DEMO = {
    enabled: process.env.USER_DEMO_MODE == 'true',
    username: process.env.USER_DEMO_USERNAME,
    email: process.env.USER_DEMO_EMAIL,
};

/**
 * Determine whether a user is a demo account (exempt from subscription checks).
 */
function isDemoUser(user) {
    return USER_DEMO.enabled && user && user.email === USER_DEMO.email && user.username === USER_DEMO.username;
}

/**
 * Determine whether a user has an active subscription.
 * - Lifetime: type=lifetime && status=active (no expiry).
 * - Monthly/yearly: status=active && subscriptionExpiresAt in the future.
 */
function isSubscriptionActive(user) {
    if (!user) return false;

    if (user.subscriptionType === 'lifetime' && user.subscriptionStatus === 'active') {
        return true;
    }

    if (['monthly', 'yearly'].includes(user.subscriptionType) && user.subscriptionStatus === 'active') {
        return !!user.subscriptionExpiresAt && new Date(user.subscriptionExpiresAt).getTime() > Date.now();
    }

    return false;
}

/**
 * Whether scheduled emails and public pages of this account may still run: it must be active and, in SaaS mode,
 * be an admin or have an active plan.
 */
async function isOwnerEntitled(userId) {
    const owner = await User.findById(userId)
        .select('active role subscriptionType subscriptionStatus subscriptionExpiresAt')
        .lean();
    if (!owner?.active) return false;
    return !config.SAAS.enabled || owner.role === 'admin' || isSubscriptionActive(owner);
}

/**
 * Global subscription guard.
 * - When SAAS is disabled, always allow (self-hosted behavior unchanged).
 * - When SAAS is enabled, demo and admin accounts are exempt; everyone else
 *   needs an active subscription. On failure, HTML requests are redirected to
 *   /pricing and API requests receive a 403.
 *
 * Must run AFTER the `auth` middleware so that `req.user` is populated.
 */
const requireSubscription = async (req, res, next) => {
    if (!SAAS_ENABLED) return next();

    try {
        const reqUser = req.user || {};
        const { email, username, password } = reqUser;

        // Demo accounts are always allowed.
        if (isDemoUser(reqUser)) return next();

        // Admin accounts are always allowed.
        if (await utils.isAdmin(email, username, password)) return next();

        const dbUser = await User.findOne({ email }).select(
            'subscriptionType subscriptionStatus subscriptionExpiresAt'
        );

        if (isSubscriptionActive(dbUser)) return next();

        log.debug('Subscription required', { email });

        if (req.accepts('html')) {
            // Keep the plan chosen before sign-up/sign-in so pricing can preselect it.
            const plan = req.query?.plan;
            return res.redirect(PLANS.includes(plan) ? `/pricing?plan=${plan}` : '/pricing');
        }
        return res.status(403).json({ message: 'An active subscription is required to access this resource.' });
    } catch (error) {
        log.error('requireSubscription', error);
        return res.status(500).json({ message: 'Subscription verification error' });
    }
};

/**
 * Paid-feature guard without the shared-demo exemption.
 * Intended for resource-consuming SaaS features such as public booking and email delivery.
 */
const requirePaidSubscription = async (req, res, next) => {
    if (!SAAS_ENABLED) return next();

    try {
        const reqUser = req.user || {};
        if (await utils.isAdmin(reqUser.email, reqUser.username, reqUser.password)) return next();

        const dbUser = await User.findOne({ email: reqUser.email }).select(
            'subscriptionType subscriptionStatus subscriptionExpiresAt'
        );
        if (isSubscriptionActive(dbUser)) return next();

        return res.status(403).json({
            code: 'SUBSCRIPTION_REQUIRED',
            message: 'An active paid plan is required to use this feature.',
        });
    } catch (error) {
        log.error('requirePaidSubscription', error);
        return res.status(500).json({ message: 'Subscription verification error' });
    }
};

/**
 * Why an account may use the platform without a plan: 'admin', 'demo', or null for regular users.
 * Uses the same rules as requireSubscription.
 */
async function getAccessExemption(user) {
    if (!user) return null;
    if (isDemoUser(user)) return 'demo';
    if (await utils.isAdmin(user.email, user.username, user.password)) return 'admin';
    return null;
}

module.exports = {
    requireSubscription,
    requirePaidSubscription,
    isSubscriptionActive,
    isOwnerEntitled,
    isDemoUser,
    getAccessExemption,
};
