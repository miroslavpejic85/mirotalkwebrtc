'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { i18nGlobals } = require('./helpers/i18n');

const source = fs.readFileSync(path.join(__dirname, '../frontend/js/paid-plan.js'), 'utf8');
const flush = () => new Promise((resolve) => setImmediate(resolve));

// `billing` is the answer of the billing request: an object, or a function that may throw.
function loadPaidPlanScript({ billing, saas = true, role = 'guest', emails = {}, answer = {} } = {}) {
    const state = { popups: [], opened: [], billingRequests: 0 };
    const elements = {};
    const context = {
        ...i18nGlobals(),
        console: { warn() {} },
        config: { SAAS: { enabled: saas }, EMAIL_INVITATION: emails },
        user: { role },
        document: { getElementById: (id) => (elements[id] ??= { addEventListener() {} }) },
        getBilling: async () => {
            state.billingRequests++;
            return typeof billing === 'function' ? billing() : billing;
        },
        Swal: {
            fire: async (options) => {
                state.popups.push(options);
                return answer;
            },
        },
        openURL: (url) => state.opened.push(url),
    };
    vm.createContext(context);
    vm.runInContext(source, context);
    return { context, state, elements };
}

test('self-hosted installs and admins are never blocked and need no billing request', async () => {
    for (const options of [{ saas: false }, { role: 'admin' }]) {
        const { context, state } = loadPaidPlanScript(options);
        assert.equal(await context.hasPaidPlanAccess(), true);
        assert.equal(context.requirePaidPlan('events'), true);
        assert.equal(state.billingRequests, 0);
    }
});

test('a demo visitor is sent to create an account, or to the plans', async () => {
    for (const [answer, url] of [
        [{ isConfirmed: true }, '/?signup=1'],
        [{ isDenied: true }, '/pricing'],
    ]) {
        const { context, state } = loadPaidPlanScript({ billing: { active: false, accessExempt: 'demo' }, answer });
        assert.equal(await context.hasPaidPlanAccess(), false);
        assert.equal(context.requirePaidPlan('booking'), false);
        await flush();
        assert.match(state.popups[0].confirmButtonText, /Create my account/);
        assert.equal(state.popups[0].showDenyButton, true);
        assert.deepEqual(state.opened, [url]);
    }
});

test('a user whose plan ended is offered the same plan again', async () => {
    const billing = { active: false, accessExempt: null, subscriptionType: 'yearly', subscriptionStatus: 'canceled' };
    const { context, state, elements } = loadPaidPlanScript({ billing, answer: { isConfirmed: true } });
    await context.loadPaidPlan();
    context.renderPaidPlanButton('events-view-plans');
    assert.match(elements['events-view-plans'].innerHTML, /Renew plan/);
    context.requirePaidPlan('webhooks');
    await flush();
    assert.match(state.popups[0].html, /no longer active/);
    assert.deepEqual(state.opened, ['/pricing?plan=yearly']);
});

test('nothing is blocked while the plan is loading or billing is unavailable, and it is asked again', async () => {
    let fail = true;
    const { context, state } = loadPaidPlanScript({
        billing: () => {
            if (fail) throw new Error('offline');
            return { active: false };
        },
    });
    const loading = context.loadPaidPlan();
    assert.equal(context.requirePaidPlan('events'), true);
    await loading;
    assert.equal(state.billingRequests, 1);
    assert.equal(await context.hasPaidPlanAccess(), true);
    fail = false;
    assert.equal(context.requirePaidPlan('events'), true);
    await flush();
    assert.equal(context.requirePaidPlan('events'), false);
    assert.equal(state.popups.length, 1);
});

test('a plan that ends with the page open shows the popup when the server refuses', async () => {
    let active = true;
    const { context, state } = loadPaidPlanScript({ billing: () => ({ active, subscriptionType: 'monthly' }) });
    await context.loadPaidPlan();
    assert.equal(context.requirePaidPlan('events'), true);
    active = false;
    assert.equal(context.handlePaidPlanError({ response: { data: { code: 'OTHER' } } }, 'events'), false);
    assert.equal(context.handlePaidPlanError(new Error('offline'), 'events'), false);
    assert.equal(
        context.handlePaidPlanError({ response: { data: { code: 'SUBSCRIPTION_REQUIRED' } } }, 'events'),
        true
    );
    await flush();
    assert.equal(state.popups.length, 1);
    assert.match(state.popups[0].confirmButtonText, /Renew plan/);
});

test('only benefits that work on this server are listed', async () => {
    const benefits = async (emails) => {
        const { context, state } = loadPaidPlanScript({ billing: { active: false }, emails });
        await context.loadPaidPlan();
        context.requirePaidPlan('events');
        context.requirePaidPlan('invitations');
        return state.popups.map(({ html }) => html.match(/<li>/g).length);
    };
    assert.deepEqual(await benefits({}), [1, 1]);
    assert.deepEqual(await benefits({ serverSide: true, reminders: true, recurring: true }), [3, 3]);
});

test('every feature used by the pages has a popup', () => {
    const { context } = loadPaidPlanScript();
    const features = vm.runInContext('Object.keys(PAID_FEATURES)', context);
    const dir = path.join(__dirname, '../frontend/js');
    const used = fs
        .readdirSync(dir)
        .map((file) => fs.readFileSync(path.join(dir, file), 'utf8'))
        .flatMap((code) => [...code.matchAll(/(?:requirePaidPlan\(|handlePaidPlanError\(\w+, )'(\w+)'/g)])
        .map(([, feature]) => feature);
    assert.deepEqual([...new Set(used)].sort(), [...features].sort());
});
