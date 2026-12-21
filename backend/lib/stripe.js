'use strict';

const logs = require('../common/logs');
const config = require('../config');

const log = new logs('Stripe');

const SAAS_ENABLED = config.SAAS.enabled;
const STRIPE_SECRET_KEY = process.env.STRIPE_SECRET_KEY;
const STRIPE_WEBHOOK_SECRET = process.env.STRIPE_WEBHOOK_SECRET;
const STRIPE_MONTHLY_PRICE_ID = process.env.STRIPE_MONTHLY_PRICE_ID;
const STRIPE_YEARLY_PRICE_ID = process.env.STRIPE_YEARLY_PRICE_ID;
const STRIPE_LIFETIME_PRICE_ID = process.env.STRIPE_LIFETIME_PRICE_ID;
// Checkout options: promotion codes are on unless disabled; business tax ID collection is opt-in.
const STRIPE_ALLOW_PROMOTION_CODES = process.env.STRIPE_ALLOW_PROMOTION_CODES !== 'false';
const STRIPE_TAX_ID_COLLECTION = process.env.STRIPE_TAX_ID_COLLECTION === 'true';

let stripe = null;
let stripeAccountIdPromise = null;

if (SAAS_ENABLED) {
    if (!STRIPE_SECRET_KEY) {
        log.error('SAAS mode enabled but STRIPE_SECRET_KEY is missing');
    } else {
        stripe = require('stripe')(STRIPE_SECRET_KEY, { apiVersion: '2026-12-16.endive' });
        log.info('Stripe initialized', {
            monthlyPrice: !!STRIPE_MONTHLY_PRICE_ID,
            yearlyPrice: !!STRIPE_YEARLY_PRICE_ID,
            lifetimePrice: !!STRIPE_LIFETIME_PRICE_ID,
            webhookSecret: !!STRIPE_WEBHOOK_SECRET,
        });
    }
}

function isEnabled() {
    return SAAS_ENABLED && !!stripe;
}

async function getSubscriptionDashboardUrl(subscriptionId, livemode = !/^(sk|rk)_test_/.test(STRIPE_SECRET_KEY || '')) {
    if (!isEnabled()) throw new Error('Stripe is not enabled');
    if (!stripeAccountIdPromise) {
        stripeAccountIdPromise = stripe.accounts
            .retrieve()
            .then((account) => {
                if (!/^acct_[A-Za-z0-9]+$/.test(account.id)) throw new Error('Stripe returned an invalid account ID');
                return account.id;
            })
            .catch((error) => {
                stripeAccountIdPromise = null;
                log.error('Unable to resolve Stripe Dashboard account', error);
                throw error;
            });
    }
    const accountId = await stripeAccountIdPromise;
    return `https://dashboard.stripe.com/${accountId}/${livemode ? '' : 'test/'}subscriptions/${encodeURIComponent(subscriptionId)}`;
}

/**
 * Return an existing Stripe customer id for the user, or create a new one.
 * Persists the customer id back to the user document.
 */
async function getOrCreateCustomer(user) {
    if (user.stripeCustomerId) return user.stripeCustomerId;

    const customer = await stripe.customers.create({
        email: user.email,
        name: user.username,
        metadata: { userId: String(user._id) },
    });

    user.stripeCustomerId = customer.id;
    await user.save();
    return customer.id;
}

/**
 * Shared Checkout Session options for every plan.
 * Tax ID collection on an existing customer needs customer_update.name and a billing address (Stripe requirement).
 */
function getCheckoutOptions() {
    const options = {};
    if (STRIPE_ALLOW_PROMOTION_CODES) options.allow_promotion_codes = true;
    if (STRIPE_TAX_ID_COLLECTION) {
        options.tax_id_collection = { enabled: true };
        options.billing_address_collection = 'required';
        options.customer_update = { name: 'auto', address: 'auto' };
    }
    return options;
}

/**
 * Create a Stripe Checkout session for the monthly subscription plan.
 */
async function createSubscriptionCheckout(user, successUrl, cancelUrl) {
    const customerId = await getOrCreateCustomer(user);
    return stripe.checkout.sessions.create({
        mode: 'subscription',
        customer: customerId,
        line_items: [{ price: STRIPE_MONTHLY_PRICE_ID, quantity: 1 }],
        success_url: successUrl,
        cancel_url: cancelUrl,
        ...getCheckoutOptions(),
        metadata: { userId: String(user._id), plan: 'monthly' },
        subscription_data: { metadata: { userId: String(user._id), plan: 'monthly' } },
    });
}

/**
 * Create a Stripe Checkout session for the yearly subscription plan.
 */
async function createYearlySubscriptionCheckout(user, successUrl, cancelUrl) {
    const customerId = await getOrCreateCustomer(user);
    return stripe.checkout.sessions.create({
        mode: 'subscription',
        customer: customerId,
        line_items: [{ price: STRIPE_YEARLY_PRICE_ID, quantity: 1 }],
        success_url: successUrl,
        cancel_url: cancelUrl,
        ...getCheckoutOptions(),
        metadata: { userId: String(user._id), plan: 'yearly' },
        subscription_data: { metadata: { userId: String(user._id), plan: 'yearly' } },
    });
}

/**
 * Create a Stripe Checkout session for the one-time lifetime payment.
 */
async function createLifetimeCheckout(user, successUrl, cancelUrl) {
    const customerId = await getOrCreateCustomer(user);
    return stripe.checkout.sessions.create({
        mode: 'payment',
        customer: customerId,
        line_items: [{ price: STRIPE_LIFETIME_PRICE_ID, quantity: 1 }],
        success_url: successUrl,
        cancel_url: cancelUrl,
        ...getCheckoutOptions(),
        invoice_creation: { enabled: true },
        metadata: { userId: String(user._id), plan: 'lifetime' },
    });
}

/**
 * Create a Stripe Billing Portal session so the user can manage their subscription.
 */
async function createBillingPortal(customerId, returnUrl) {
    return stripe.billingPortal.sessions.create({
        customer: customerId,
        return_url: returnUrl,
    });
}

/**
 * Verify and construct a Stripe webhook event from the raw request body.
 */
function constructEvent(rawBody, signature) {
    return stripe.webhooks.constructEvent(rawBody, signature, STRIPE_WEBHOOK_SECRET);
}

/**
 * Retrieve a subscription by id (used to read current_period_end).
 */
async function retrieveSubscription(subscriptionId) {
    return stripe.subscriptions.retrieve(subscriptionId);
}

/**
 * Upgrade an existing recurring subscription to the yearly price.
 */
async function upgradeSubscriptionToYearly(subscriptionId) {
    const subscription = await stripe.subscriptions.retrieve(subscriptionId);
    const subscriptionItem = subscription.items?.data?.[0];
    if (!subscriptionItem?.id) throw new Error('Subscription item not found');

    return stripe.subscriptions.update(subscriptionId, {
        items: [{ id: subscriptionItem.id, price: STRIPE_YEARLY_PRICE_ID }],
        metadata: { plan: 'yearly' },
        proration_behavior: 'always_invoice',
        cancel_at_period_end: false,
    });
}

/**
 * Cancel a recurring subscription immediately.
 */
async function cancelSubscription(subscriptionId) {
    return stripe.subscriptions.cancel(subscriptionId);
}

/**
 * Retrieve a Checkout Session by id (used to verify payment on the success page).
 */
async function retrieveCheckoutSession(sessionId) {
    return stripe.checkout.sessions.retrieve(sessionId, {
        expand: ['line_items', 'payment_intent.latest_charge'],
    });
}

async function retrieveCharge(chargeId) {
    return stripe.charges.retrieve(chargeId);
}

async function listCheckoutSessionsForPayment(paymentIntentId) {
    return stripe.checkout.sessions.list({ payment_intent: paymentIntentId, limit: 100 });
}

async function retrievePaymentIntent(paymentIntentId) {
    return stripe.paymentIntents.retrieve(paymentIntentId, { expand: ['latest_charge'] });
}

async function retrieveCustomer(customerId) {
    return stripe.customers.retrieve(customerId);
}

async function retrievePrice(priceId) {
    return stripe.prices.retrieve(priceId);
}

/**
 * Cancel any active subscription and delete the Stripe customer for a user
 * that is being removed. Safe to call when Stripe is disabled (no-op) and
 * tolerant of resources that were already removed on Stripe's side.
 */
async function cleanupUserBilling(user) {
    if (!isEnabled() || !user) return;

    if (user.stripeSubscriptionId) {
        try {
            await stripe.subscriptions.cancel(user.stripeSubscriptionId);
            log.debug('Subscription canceled on account deletion', {
                subscription: user.stripeSubscriptionId,
            });
        } catch (error) {
            // Ignore "already canceled / not found" so account deletion can proceed.
            if (error?.code !== 'resource_missing') {
                log.error('cleanupUserBilling: failed to cancel subscription', error);
                throw error;
            }
        }
    }

    if (user.stripeCustomerId) {
        try {
            await stripe.customers.del(user.stripeCustomerId);
            log.debug('Customer deleted on account deletion', { customer: user.stripeCustomerId });
        } catch (error) {
            if (error?.code !== 'resource_missing') {
                log.error('cleanupUserBilling: failed to delete customer', error);
                throw error;
            }
        }
    }
}

module.exports = {
    isEnabled,
    getSubscriptionDashboardUrl,
    getOrCreateCustomer,
    createSubscriptionCheckout,
    createYearlySubscriptionCheckout,
    createLifetimeCheckout,
    createBillingPortal,
    constructEvent,
    retrieveSubscription,
    upgradeSubscriptionToYearly,
    cancelSubscription,
    retrieveCheckoutSession,
    retrieveCharge,
    listCheckoutSessionsForPayment,
    retrievePaymentIntent,
    retrieveCustomer,
    retrievePrice,
    cleanupUserBilling,
};
