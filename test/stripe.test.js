'use strict';

/**
 * Unit tests for backend/lib/stripe.js
 *
 * These tests use the Node.js built-in test runner (node:test) and assert
 * module, so no extra dependencies are required. Run with:
 *   npm test
 *
 * The Stripe SDK is mocked (we never hit the network / a real Stripe account),
 * so we can verify that the wrapper:
 *   - pins the API version the installed SDK expects,
 *   - forwards the right arguments to the Stripe SDK,
 *   - reuses an existing customer id instead of creating a duplicate.
 *
 * Because backend/lib/stripe.js reads config + process.env and requires the
 * `stripe` package at module-load time, every test loads the module in a fresh
 * child module registry after installing the mock and the required env vars.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const Module = require('node:module');
const Stripe = require('stripe');

// The API version pinned by backend/lib/stripe.js. This must match the version
// expected by the installed Stripe Node SDK (v23.4 -> '2026-12-16.endive').
// Update this constant if the SDK / lib pin changes.
const EXPECTED_API_VERSION = '2026-12-16.endive';

const LIB_PATH = path.resolve(__dirname, '../backend/lib/stripe.js');
const CONFIG_PATH = path.resolve(__dirname, '../backend/config.js');

/**
 * Load a fresh instance of backend/lib/stripe.js with the `stripe` package and
 * backend/config replaced by lightweight fakes.
 *
 * @param {object} opts
 * @param {boolean} opts.saasEnabled  Value for config.SAAS.enabled.
 * @param {object}  opts.env          Extra process.env values to set for load.
 * @returns {{ lib: object, fakeStripe: object, initArgs: any[] }}
 */
function loadStripeLib({ saasEnabled = true, env = {} } = {}) {
    // Record how the mock Stripe constructor was invoked.
    const initArgs = [];

    // A minimal fake of the Stripe SDK surface used by the wrapper.
    const fakeStripe = {
        accounts: {
            retrieve: async () => ({ id: 'acct_test123' }),
        },
        customers: {
            create: async (params) => ({ id: 'cus_test_123', __params: params }),
        },
        checkout: {
            sessions: {
                create: async (params) => ({
                    id: 'cs_test_123',
                    url: 'https://stripe.test/checkout',
                    __params: params,
                }),
                retrieve: async (id) => ({ id, payment_status: 'paid', __retrieved: true }),
            },
        },
        billingPortal: {
            sessions: {
                create: async (params) => ({ id: 'bps_test_123', url: 'https://stripe.test/portal', __params: params }),
            },
        },
        webhooks: {
            constructEvent: (rawBody, signature, secret) => ({
                type: 'checkout.session.completed',
                __rawBody: rawBody,
                __signature: signature,
                __secret: secret,
            }),
        },
        subscriptions: {
            retrieve: async (id) => ({ id, status: 'active', __retrieved: true }),
            update: async (id, params) => ({ id, status: 'active', __params: params }),
            cancel: async (id) => ({ id, status: 'canceled' }),
        },
        prices: {
            retrieve: async (id) => ({ id, unit_amount: 900, currency: 'usd' }),
        },
    };

    // Constructor stand-in for `require('stripe')(secretKey, opts)`.
    const stripeFactory = function stripeFactory(secretKey, opts) {
        initArgs.push({ secretKey, opts });
        return fakeStripe;
    };

    const fakeConfig = {
        SAAS: {
            enabled: saasEnabled,
            stripePublishableKey: 'pk_test',
            monthlyPriceId: 'price_monthly',
            yearlyPriceId: 'price_yearly',
            lifetimePriceId: 'price_lifetime',
            pricing: { monthly: '$9', yearly: '$79', lifetime: '$199' },
        },
    };

    // Intercept require() for the two modules we want to control, and load the
    // lib in isolation from any previously cached copy.
    const originalLoad = Module._load;
    const previousEnv = { ...process.env };

    // Apply env used by the lib at load time.
    process.env.STRIPE_SECRET_KEY = 'sk_test_load';
    process.env.STRIPE_WEBHOOK_SECRET = 'whsec_test';
    process.env.STRIPE_MONTHLY_PRICE_ID = 'price_monthly';
    process.env.STRIPE_YEARLY_PRICE_ID = 'price_yearly';
    process.env.STRIPE_LIFETIME_PRICE_ID = 'price_lifetime';
    Object.assign(process.env, env);

    Module._load = function (request, parent, isMain) {
        if (request === 'stripe') return stripeFactory;
        const resolved = (() => {
            try {
                return Module._resolveFilename(request, parent, isMain);
            } catch {
                return null;
            }
        })();
        if (resolved === CONFIG_PATH) return fakeConfig;
        return originalLoad.call(this, request, parent, isMain);
    };

    try {
        delete require.cache[LIB_PATH];
        delete require.cache[CONFIG_PATH];
        const lib = require(LIB_PATH);
        return { lib, fakeStripe, initArgs };
    } finally {
        Module._load = originalLoad;
        delete require.cache[LIB_PATH];
        delete require.cache[CONFIG_PATH];
        // Restore env to avoid leaking between tests.
        for (const key of Object.keys(process.env)) {
            if (!(key in previousEnv)) delete process.env[key];
        }
        Object.assign(process.env, previousEnv);
    }
}

test('the pinned API version matches the installed Stripe SDK', () => {
    assert.equal(EXPECTED_API_VERSION, Stripe.API_VERSION);
});

test('Dashboard subscription links scope test and live mode to the API key account', async () => {
    const { lib, fakeStripe } = loadStripeLib();
    let lookups = 0;
    fakeStripe.accounts.retrieve = async () => {
        lookups++;
        return { id: 'acct_test123' };
    };
    const urls = await Promise.all([
        lib.getSubscriptionDashboardUrl('sub_test'),
        lib.getSubscriptionDashboardUrl('sub_live', true),
    ]);
    assert.deepEqual(urls, [
        'https://dashboard.stripe.com/acct_test123/test/subscriptions/sub_test',
        'https://dashboard.stripe.com/acct_test123/subscriptions/sub_live',
    ]);
    assert.equal(lookups, 1);
    assert.equal(
        await lib.getSubscriptionDashboardUrl('sub_/encoded', false),
        'https://dashboard.stripe.com/acct_test123/test/subscriptions/sub_%2Fencoded'
    );
    assert.equal(lookups, 1);
});

test('Dashboard account lookups surface failures and retry rather than caching rejection', async () => {
    const { lib, fakeStripe } = loadStripeLib();
    let lookups = 0;
    fakeStripe.accounts.retrieve = async () => {
        if (++lookups === 1) throw new Error('Stripe unavailable');
        return { id: 'acct_test123' };
    };
    await assert.rejects(lib.getSubscriptionDashboardUrl('sub_test'), /Stripe unavailable/);
    assert.equal(
        await lib.getSubscriptionDashboardUrl('sub_test'),
        'https://dashboard.stripe.com/acct_test123/test/subscriptions/sub_test'
    );
    assert.equal(lookups, 2);
});

test('Dashboard links reject invalid account IDs and disabled Stripe integrations', async () => {
    const { lib, fakeStripe } = loadStripeLib();
    fakeStripe.accounts.retrieve = async () => ({ id: 'invalid/account' });
    await assert.rejects(lib.getSubscriptionDashboardUrl('sub_test'), /invalid account ID/);
    const disabled = loadStripeLib({ saasEnabled: false });
    await assert.rejects(disabled.lib.getSubscriptionDashboardUrl('sub_test'), /Stripe is not enabled/);
});

test('initializes the Stripe SDK with the pinned API version when SAAS is enabled', () => {
    const { lib, initArgs } = loadStripeLib({ saasEnabled: true });

    assert.equal(lib.isEnabled(), true, 'isEnabled() should be true when SAAS is on and a secret key is present');
    assert.equal(initArgs.length, 1, 'Stripe should be constructed exactly once');
    assert.equal(initArgs[0].secretKey, 'sk_test_load');
    assert.equal(
        initArgs[0].opts.apiVersion,
        EXPECTED_API_VERSION,
        `apiVersion must match the SDK-pinned version (${EXPECTED_API_VERSION})`
    );
});

test('does not initialize Stripe and reports disabled when SAAS is off', () => {
    const { lib, initArgs } = loadStripeLib({ saasEnabled: false });

    assert.equal(initArgs.length, 0, 'Stripe should not be constructed when SAAS is disabled');
    assert.equal(lib.isEnabled(), false, 'isEnabled() should be false when SAAS is disabled');
});

test('reports disabled when SAAS is enabled but the secret key is missing', () => {
    const { lib, initArgs } = loadStripeLib({ saasEnabled: true, env: { STRIPE_SECRET_KEY: '' } });

    assert.equal(initArgs.length, 0, 'Stripe should not be constructed without a secret key');
    assert.equal(lib.isEnabled(), false);
});

test('createSubscriptionCheckout creates a subscription-mode session for the monthly price', async () => {
    const { lib } = loadStripeLib({ saasEnabled: true });

    const user = {
        _id: 'u1',
        email: 'a@b.c',
        username: 'alice',
        stripeCustomerId: 'cus_existing',
        save: async () => {},
    };
    const session = await lib.createSubscriptionCheckout(user, 'https://ok', 'https://cancel');

    assert.equal(session.__params.mode, 'subscription');
    assert.equal(session.__params.customer, 'cus_existing');
    assert.deepEqual(session.__params.line_items, [{ price: 'price_monthly', quantity: 1 }]);
    assert.equal(session.__params.success_url, 'https://ok');
    assert.equal(session.__params.cancel_url, 'https://cancel');
    assert.equal(session.__params.metadata.plan, 'monthly');
    assert.equal(session.__params.metadata.userId, 'u1');
});

test('createYearlySubscriptionCheckout creates a subscription-mode session for the yearly price', async () => {
    const { lib } = loadStripeLib({ saasEnabled: true });

    const user = {
        _id: 'u-yearly',
        email: 'yearly@example.com',
        username: 'yearly-user',
        stripeCustomerId: 'cus_existing',
        save: async () => {},
    };
    const session = await lib.createYearlySubscriptionCheckout(user, 'https://ok', 'https://cancel');

    assert.equal(session.__params.mode, 'subscription');
    assert.deepEqual(session.__params.line_items, [{ price: 'price_yearly', quantity: 1 }]);
    assert.equal(session.__params.metadata.plan, 'yearly');
    assert.equal(session.__params.subscription_data.metadata.plan, 'yearly');
});

test('createLifetimeCheckout creates a payment-mode session for the lifetime price', async () => {
    const { lib } = loadStripeLib({ saasEnabled: true });

    const user = { _id: 'u2', email: 'x@y.z', username: 'bob', stripeCustomerId: 'cus_existing', save: async () => {} };
    const session = await lib.createLifetimeCheckout(user, 'https://ok', 'https://cancel');

    assert.equal(session.__params.mode, 'payment');
    assert.deepEqual(session.__params.line_items, [{ price: 'price_lifetime', quantity: 1 }]);
    assert.equal(session.__params.metadata.plan, 'lifetime');
    assert.deepEqual(session.__params.invoice_creation, { enabled: true });
});

test('checkout sessions allow promotion codes by default without collecting tax IDs', async () => {
    const { lib } = loadStripeLib({ saasEnabled: true });
    const user = {
        _id: 'u3',
        email: 'p@q.r',
        username: 'carol',
        stripeCustomerId: 'cus_existing',
        save: async () => {},
    };

    for (const create of [
        lib.createSubscriptionCheckout,
        lib.createYearlySubscriptionCheckout,
        lib.createLifetimeCheckout,
    ]) {
        const session = await create(user, 'https://ok', 'https://cancel');
        assert.equal(session.__params.allow_promotion_codes, true);
        assert.equal(session.__params.tax_id_collection, undefined);
        assert.equal(session.__params.customer_update, undefined);
    }
});

test('checkout sessions follow the promotion code and tax ID env switches', async () => {
    const { lib } = loadStripeLib({
        saasEnabled: true,
        env: { STRIPE_ALLOW_PROMOTION_CODES: 'false', STRIPE_TAX_ID_COLLECTION: 'true' },
    });
    const user = {
        _id: 'u4',
        email: 's@t.u',
        username: 'dave',
        stripeCustomerId: 'cus_existing',
        save: async () => {},
    };

    const session = await lib.createLifetimeCheckout(user, 'https://ok', 'https://cancel');

    assert.equal(session.__params.allow_promotion_codes, undefined);
    assert.deepEqual(session.__params.tax_id_collection, { enabled: true });
    assert.equal(session.__params.billing_address_collection, 'required');
    assert.deepEqual(session.__params.customer_update, { name: 'auto', address: 'auto' });
});

test('getOrCreateCustomer reuses an existing customer id without calling Stripe', async () => {
    const { lib, fakeStripe } = loadStripeLib({ saasEnabled: true });

    let createCalled = false;
    fakeStripe.customers.create = async () => {
        createCalled = true;
        return { id: 'cus_should_not_be_used' };
    };

    const user = {
        _id: 'u3',
        email: 'a@b.c',
        username: 'alice',
        stripeCustomerId: 'cus_existing',
        save: async () => {},
    };
    const id = await lib.getOrCreateCustomer(user);

    assert.equal(id, 'cus_existing');
    assert.equal(createCalled, false, 'Stripe customers.create must not be called when a customer id already exists');
});

test('getOrCreateCustomer creates and persists a new customer id when missing', async () => {
    const { lib } = loadStripeLib({ saasEnabled: true });

    let saved = false;
    const user = {
        _id: 'u4',
        email: 'new@user.com',
        username: 'carol',
        stripeCustomerId: undefined,
        save: async () => {
            saved = true;
        },
    };

    const id = await lib.getOrCreateCustomer(user);

    assert.equal(id, 'cus_test_123');
    assert.equal(user.stripeCustomerId, 'cus_test_123', 'the new customer id should be written back to the user');
    assert.equal(saved, true, 'the user document should be persisted after creating a customer');
});

test('constructEvent verifies the webhook signature with the configured secret', () => {
    const { lib } = loadStripeLib({ saasEnabled: true, env: { STRIPE_WEBHOOK_SECRET: 'whsec_expected' } });

    const event = lib.constructEvent(Buffer.from('{}'), 'sig_header');

    assert.equal(event.__secret, 'whsec_expected');
    assert.equal(event.__signature, 'sig_header');
    assert.equal(event.type, 'checkout.session.completed');
});

test('createBillingPortal forwards the customer id and return url', async () => {
    const { lib } = loadStripeLib({ saasEnabled: true });

    const portal = await lib.createBillingPortal('cus_existing', 'https://return');

    assert.equal(portal.__params.customer, 'cus_existing');
    assert.equal(portal.__params.return_url, 'https://return');
});

test('cancelSubscription cancels the recurring Stripe subscription', async () => {
    const { lib, fakeStripe } = loadStripeLib({ saasEnabled: true });

    let canceledId;
    fakeStripe.subscriptions.cancel = async (id) => {
        canceledId = id;
        return { id, status: 'canceled' };
    };

    const subscription = await lib.cancelSubscription('sub_monthly');

    assert.equal(canceledId, 'sub_monthly');
    assert.equal(subscription.status, 'canceled');
});

test('upgradeSubscriptionToYearly replaces the existing item and invoices the proration', async () => {
    const { lib, fakeStripe } = loadStripeLib({ saasEnabled: true });
    fakeStripe.subscriptions.retrieve = async (id) => ({
        id,
        items: { data: [{ id: 'si_monthly' }] },
    });

    const subscription = await lib.upgradeSubscriptionToYearly('sub_monthly');

    assert.equal(subscription.id, 'sub_monthly');
    assert.deepEqual(subscription.__params.items, [{ id: 'si_monthly', price: 'price_yearly' }]);
    assert.deepEqual(subscription.__params.metadata, { plan: 'yearly' });
    assert.equal(subscription.__params.proration_behavior, 'always_invoice');
    assert.equal(subscription.__params.cancel_at_period_end, false);
});

test('retrievePrice loads the configured Stripe Price object', async () => {
    const { lib } = loadStripeLib({ saasEnabled: true });

    const price = await lib.retrievePrice('price_monthly');

    assert.equal(price.id, 'price_monthly');
    assert.equal(price.unit_amount, 900);
    assert.equal(price.currency, 'usd');
});

test('retrieveCheckoutSession expands purchased prices and the current payment charge', async () => {
    const { lib, fakeStripe } = loadStripeLib();
    fakeStripe.checkout.sessions.retrieve = async (id, options) => {
        assert.equal(id, 'cs_lifetime');
        assert.deepEqual(options.expand, ['line_items', 'payment_intent.latest_charge']);
        return { id };
    };
    await lib.retrieveCheckoutSession('cs_lifetime');
});

test('payment reversal helpers retrieve charges and payment-specific Checkout Sessions', async () => {
    const { lib, fakeStripe } = loadStripeLib();
    fakeStripe.charges = { retrieve: async (id) => ({ id }) };
    fakeStripe.checkout.sessions.list = async (params) => {
        assert.deepEqual(params, { payment_intent: 'pi_lifetime', limit: 100 });
        return { data: [{ id: 'cs_lifetime' }] };
    };
    assert.equal((await lib.retrieveCharge('ch_lifetime')).id, 'ch_lifetime');
    assert.equal((await lib.listCheckoutSessionsForPayment('pi_lifetime')).data[0].id, 'cs_lifetime');
});

test('cleanupUserBilling cancels the subscription before deleting the customer', async () => {
    const { lib, fakeStripe } = loadStripeLib({ saasEnabled: true });
    const operations = [];
    fakeStripe.subscriptions.cancel = async (id) => operations.push(`subscription:${id}`);
    fakeStripe.customers.del = async (id) => operations.push(`customer:${id}`);

    await lib.cleanupUserBilling({ stripeSubscriptionId: 'sub_1', stripeCustomerId: 'cus_1' });

    assert.deepEqual(operations, ['subscription:sub_1', 'customer:cus_1']);
});

test('cleanupUserBilling propagates Stripe failures before deleting the customer', async () => {
    const { lib, fakeStripe } = loadStripeLib({ saasEnabled: true });
    let customerDeleted = false;
    fakeStripe.subscriptions.cancel = async () => {
        throw new Error('Stripe unavailable');
    };
    fakeStripe.customers.del = async () => {
        customerDeleted = true;
    };

    await assert.rejects(
        lib.cleanupUserBilling({ stripeSubscriptionId: 'sub_1', stripeCustomerId: 'cus_1' }),
        /Stripe unavailable/
    );
    assert.equal(customerDeleted, false);
});

test('cleanupUserBilling tolerates Stripe resources that are already missing', async () => {
    const { lib, fakeStripe } = loadStripeLib({ saasEnabled: true });
    const missing = Object.assign(new Error('Resource missing'), { code: 'resource_missing' });
    fakeStripe.subscriptions.cancel = async () => {
        throw missing;
    };
    fakeStripe.customers.del = async () => {
        throw missing;
    };

    await assert.doesNotReject(
        lib.cleanupUserBilling({ stripeSubscriptionId: 'sub_missing', stripeCustomerId: 'cus_missing' })
    );
});
