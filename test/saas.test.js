'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const SAAS_PATH = path.resolve(__dirname, '../backend/middleware/saas.js');
const MOCKS = {
    [path.resolve(__dirname, '../backend/common/utils.js')]: {
        isAdmin: async (email) => email === 'admin@example.com',
    },
    [path.resolve(__dirname, '../backend/config.js')]: { SAAS: { enabled: true } },
    [path.resolve(__dirname, '../backend/models/users.js')]: {
        findOne: () => ({ select: async () => null }),
    },
};

function loadSaas() {
    const previous = {};
    for (const [modulePath, exports] of Object.entries(MOCKS)) {
        previous[modulePath] = require.cache[modulePath];
        require.cache[modulePath] = { id: modulePath, filename: modulePath, loaded: true, exports };
    }
    delete require.cache[SAAS_PATH];
    const saas = require(SAAS_PATH);

    return {
        saas,
        cleanup() {
            delete require.cache[SAAS_PATH];
            for (const modulePath of Object.keys(MOCKS)) {
                if (previous[modulePath]) require.cache[modulePath] = previous[modulePath];
                else delete require.cache[modulePath];
            }
        },
    };
}

for (const [query, expected] of [
    [{}, '/pricing'],
    [{ plan: 'yearly' }, '/pricing?plan=yearly'],
    [{ plan: 'lifetime' }, '/pricing?plan=lifetime'],
    [{ plan: 'bogus' }, '/pricing'],
    [{ plan: ['yearly'] }, '/pricing'],
]) {
    test(`unsubscribed dashboard visit redirects to ${expected} (plan=${JSON.stringify(query.plan)})`, async (t) => {
        const harness = loadSaas();
        t.after(harness.cleanup);
        let redirectedTo = null;

        await harness.saas.requireSubscription(
            { user: { email: 'user@example.com', username: 'user' }, query, accepts: () => true },
            { redirect: (url) => (redirectedTo = url) },
            () => assert.fail('next should not be called')
        );

        assert.equal(redirectedTo, expected);
    });
}

test('getAccessExemption identifies admins and leaves regular users to billing', async (t) => {
    const harness = loadSaas();
    t.after(harness.cleanup);

    assert.equal(await harness.saas.getAccessExemption({ email: 'admin@example.com', username: 'admin' }), 'admin');
    assert.equal(await harness.saas.getAccessExemption({ email: 'user@example.com', username: 'user' }), null);
    assert.equal(await harness.saas.getAccessExemption(null), null);
});
