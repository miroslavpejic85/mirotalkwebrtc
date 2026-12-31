'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { i18nGlobals } = require('./helpers/i18n');

const source = fs.readFileSync(path.resolve(__dirname, '../frontend/js/pricing.js'), 'utf8');

function loadPricing({ billing, token = 'session-token', confirmed = true, error } = {}) {
    const messages = [];
    const calls = [];
    const context = {
        ...i18nGlobals(),
        window: {
            matchMedia: () => ({ matches: false }),
            location: { href: '/pricing' },
            sessionStorage: { userToken: token },
        },
        document: { addEventListener() {} },
        Swal: { fire: async () => ({ isConfirmed: confirmed }) },
        stripeChangePlan: async (plan) => {
            calls.push(plan);
            if (error) throw error;
            return billing;
        },
        popupMessage: (...message) => messages.push(message),
    };
    vm.createContext(context);
    vm.runInContext(source, context);
    context.renderPricingBilling = () => {};
    context.loadPricingBilling = () => {};
    return { context, messages, calls };
}

test('active annual upgrade redirects to the dashboard with the existing token', async () => {
    const { context, calls } = loadPricing({
        billing: { active: true, subscriptionType: 'yearly' },
        token: 'token/value',
    });
    await context.upgradeToYearly({ disabled: false, textContent: 'Upgrade to Annual' });
    assert.equal(context.window.location.href, '/client/?token=token%2Fvalue');
    assert.deepEqual(calls, ['yearly']);
});

test('active annual upgrade supports cookie authentication without a stored token', async () => {
    const { context } = loadPricing({ billing: { active: true, subscriptionType: 'yearly' }, token: '' });
    await context.upgradeToYearly({ disabled: false, textContent: 'Upgrade to Annual' });
    assert.equal(context.window.location.href, '/client');
});

for (const billing of [
    { active: false, subscriptionType: 'yearly' },
    { active: true, subscriptionType: 'monthly' },
]) {
    test(`unconfirmed annual upgrade stays on pricing (${billing.subscriptionType}, active=${billing.active})`, async () => {
        const { context, messages } = loadPricing({ billing });
        await context.upgradeToYearly({ disabled: false, textContent: 'Upgrade to Annual' });
        assert.equal(context.window.location.href, '/pricing');
        assert.equal(messages[0][0], 'info');
    });
}

test('failed annual upgrade stays on pricing and restores the upgrade button', async () => {
    const { context, messages } = loadPricing({ error: new Error('Stripe unavailable') });
    const button = { disabled: false, textContent: 'Upgrade to Annual' };
    await context.upgradeToYearly(button);
    assert.equal(context.window.location.href, '/pricing');
    assert.equal(button.disabled, false);
    assert.equal(button.textContent, 'Upgrade to Annual');
    assert.equal(messages[0][0], 'error');
});

test('canceling annual upgrade does not change the plan or redirect', async () => {
    const { context, calls } = loadPricing({ confirmed: false });
    await context.upgradeToYearly({ disabled: false, textContent: 'Upgrade to Annual' });
    assert.equal(context.window.location.href, '/pricing');
    assert.deepEqual(calls, []);
});

function createElement() {
    const classes = new Set(['hidden']);
    return {
        textContent: '',
        classList: {
            toggle: (name, force) => (force ? classes.add(name) : classes.delete(name)),
            contains: (name) => classes.has(name),
        },
    };
}

function loadPromoPricing() {
    const elements = {};
    const { context } = loadPricing();
    context.document.getElementById = (id) => (elements[id] ||= createElement());
    return { context, elements };
}

const STRIPE_PLANS = {
    monthly: { unitAmount: 900, currency: 'usd' },
    yearly: { unitAmount: 7900, currency: 'usd' },
    lifetime: { unitAmount: 19900, currency: 'usd' },
};

test('promo hides regular prices and badge when they are not higher than Stripe prices', () => {
    const { context, elements } = loadPromoPricing();
    context.loadPricingAppConfig({
        saas: { promo: { active: true, text: 'Save 50%', regularPrices: { monthly: '$9', yearly: '$79' } } },
    });
    vm.runInContext(`stripePlans = ${JSON.stringify(STRIPE_PLANS)}; renderPromoPrices();`, context);

    assert.equal(elements.monthlyRegularPrice.classList.contains('hidden'), true);
    assert.equal(elements.yearlyRegularPrice.textContent, '');
    assert.equal(elements.pricingPromo.classList.contains('hidden'), true);
});

test('promo shows only genuinely discounted regular prices in the Stripe format', () => {
    const { context, elements } = loadPromoPricing();
    context.loadPricingAppConfig({
        saas: {
            promo: {
                active: true,
                text: 'Save 50%',
                regularPrices: { monthly: '$18', yearly: '$79', lifetime: '$1,299.50' },
            },
        },
    });
    // Before Stripe prices load, nothing can be compared yet.
    assert.equal(elements.pricingPromo.classList.contains('hidden'), true);

    vm.runInContext(`stripePlans = ${JSON.stringify(STRIPE_PLANS)}; renderPromoPrices();`, context);

    assert.equal(elements.monthlyRegularPrice.textContent, '$18');
    assert.equal(elements.yearlyRegularPrice.classList.contains('hidden'), true);
    assert.equal(elements.lifetimeRegularPrice.textContent, '$1,299.50');
    assert.equal(elements.pricingPromo.classList.contains('hidden'), false);
    assert.equal(elements.pricingPromoText.textContent, 'Save 50%');
});

test('promo badge without configured regular prices keeps showing', () => {
    const { context, elements } = loadPromoPricing();
    context.loadPricingAppConfig({ saas: { promo: { active: true, text: 'Launch offer', regularPrices: {} } } });
    assert.equal(elements.pricingPromo.classList.contains('hidden'), false);
});

test('price amounts parse thousands and decimal separators', () => {
    const { context } = loadPricing();
    assert.equal(context.parsePriceAmount('$1,299'), 1299);
    assert.equal(context.parsePriceAmount('€79,50'), 79.5);
    assert.equal(context.parsePriceAmount('1.299,00 kr'), 1299);
    assert.equal(context.parsePriceAmount('free'), null);
    assert.equal(context.formatStripePrice({ unitAmount: 900, currency: 'usd' }), '$9');
    assert.equal(context.formatStripePrice({ unitAmount: 950, currency: 'usd' }), '$9.50');
});

for (const [result, expectedUrl] of [
    [{ isConfirmed: true }, '/?plan=yearly'],
    [{ isDenied: true }, '/?signup=1&plan=yearly'],
]) {
    test(`sign-in prompt keeps the chosen plan (${expectedUrl})`, async () => {
        const { context } = loadPricing();
        context.Swal.fire = async () => result;
        await context.showAccountRequiredModal({ icon: 'info', title: 'Sign in', html: '', plan: 'yearly' });
        assert.equal(context.window.location.href, expectedUrl);
    });
}

for (const [name, plans, expected] of [
    [
        'shows the monthly equivalent and percentage saved',
        {
            monthly: { unitAmount: 900, currency: 'usd', interval: 'month' },
            yearly: { unitAmount: 7900, currency: 'usd', interval: 'year' },
        },
        '≈ $6.58/mo · save 27%',
    ],
    [
        'hides the saving when annual is not cheaper',
        {
            monthly: { unitAmount: 900, currency: 'usd', interval: 'month' },
            yearly: { unitAmount: 10800, currency: 'usd', interval: 'year' },
        },
        'Billed once a year',
    ],
    [
        'hides the saving when currencies differ',
        {
            monthly: { unitAmount: 900, currency: 'usd', interval: 'month' },
            yearly: { unitAmount: 7900, currency: 'eur', interval: 'year' },
        },
        'Billed once a year',
    ],
]) {
    test(`annual saving ${name}`, () => {
        const { context, elements } = loadPromoPricing();
        vm.runInContext(`stripePlans = ${JSON.stringify(plans)}; renderAnnualSaving();`, context);
        assert.equal(elements.yearlySaving.textContent, expected);
        assert.equal(elements.yearlySaving.classList.contains('is-saving'), expected.startsWith('≈'));
    });
}

test('dashboard redirect after activation flags the one-time plan welcome', async () => {
    const { context } = loadPricing({ billing: { active: true, subscriptionType: 'yearly' } });
    await context.upgradeToYearly({ disabled: false, textContent: 'Upgrade to Annual' });
    assert.equal(context.window.sessionStorage.planWelcome, '1');
});

for (const [name, billing, visible] of [
    ['never subscribed', { active: false, accessExempt: null, subscriptionType: null }, true],
    ['expired plan', { active: false, accessExempt: null, subscriptionType: 'monthly' }, true],
    ['active plan', { active: true, accessExempt: null, subscriptionType: 'lifetime' }, false],
    ['demo', { active: false, accessExempt: 'demo', subscriptionType: null }, false],
    ['admin', { active: false, accessExempt: 'admin', subscriptionType: null }, false],
]) {
    test(`delete account button is ${visible ? 'shown' : 'hidden'} for ${name}`, () => {
        const elements = {};
        const context = {
            ...i18nGlobals(),
            window: { matchMedia: () => ({ matches: false }) },
            document: {
                addEventListener() {},
                getElementById: (id) =>
                    (elements[id] ||= Object.assign(createElement(), {
                        classList: { ...createElement().classList, remove() {} },
                    })),
            },
        };
        vm.createContext(context);
        vm.runInContext(source, context);
        context.renderPricingBilling(billing);
        assert.equal(elements.pricingDeleteAccount.classList.contains('hidden'), !visible);
    });
}

function loadDeleteAccount({ confirmed = true, error } = {}) {
    const { context, messages } = loadPricing({ confirmed });
    const calls = [];
    context.userGetMe = async () => ({ _id: 'user-1' });
    context.userDelete = async (id) => {
        calls.push(id);
        if (error) throw error;
    };
    context.clearStoredSession = () => calls.push('session-cleared');
    return { context, messages, calls };
}

test('confirmed account deletion deletes the signed-in user and logs out', async () => {
    const { context, calls } = loadDeleteAccount();
    await context.deleteMyAccount({ disabled: false });
    assert.deepEqual(calls, ['user-1', 'session-cleared']);
    assert.equal(context.window.location.href, '/logout');
});

test('canceled account deletion changes nothing', async () => {
    const { context, calls } = loadDeleteAccount({ confirmed: false });
    await context.deleteMyAccount({ disabled: false });
    assert.deepEqual(calls, []);
    assert.equal(context.window.location.href, '/pricing');
});

test('failed account deletion keeps the session and re-enables the button', async () => {
    const { context, messages, calls } = loadDeleteAccount({ error: new Error('Stripe unavailable') });
    const button = { disabled: false };
    await context.deleteMyAccount(button);
    assert.deepEqual(calls, ['user-1']);
    assert.equal(button.disabled, false);
    assert.equal(context.window.location.href, '/pricing');
    assert.equal(messages[0][0], 'error');
});
