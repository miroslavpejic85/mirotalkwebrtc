'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const path = require('node:path');

const UTILS_PATH = path.resolve(__dirname, '../backend/common/utils.js');
const USER_PATH = path.resolve(__dirname, '../backend/models/users.js');

function loadUtils(env, users = []) {
    const keys = Object.keys(env);
    const previous = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
    Object.assign(process.env, env);
    const previousUser = require.cache[USER_PATH];
    const findOne = (query) => {
        const found = users.find((u) => Object.entries(query).every(([k, v]) => u[k] === v)) || null;
        return { select: () => ({ lean: async () => found }) };
    };
    require.cache[USER_PATH] = {
        id: USER_PATH,
        filename: USER_PATH,
        loaded: true,
        exports: { findOne },
    };
    delete require.cache[UTILS_PATH];
    const utils = require(UTILS_PATH);
    return () => {
        delete require.cache[UTILS_PATH];
        if (previousUser) require.cache[USER_PATH] = previousUser;
        else delete require.cache[USER_PATH];
        for (const k of keys) {
            if (previous[k] === undefined) delete process.env[k];
            else process.env[k] = previous[k];
        }
        return utils;
    };
}

const ENV = {
    ADMIN_EMAIL: 'admin@example.com',
    ADMIN_USERNAME: 'admin',
    ADMIN_PASSWORD: 'correct-horse-battery',
    USER_DEMO_EMAIL: 'demo@example.com',
    USER_DEMO_USERNAME: 'demo',
    USER_DEMO_PASSWORD: 'demo-password',
};

test('isAdmin compares credentials with crypto.timingSafeEqual', async (t) => {
    const restore = loadUtils(ENV);
    const utils = require(UTILS_PATH);
    const spy = t.mock.method(crypto, 'timingSafeEqual');

    assert.equal(await utils.isAdmin('admin@example.com', 'admin', 'correct-horse-battery'), true);
    assert.ok(spy.mock.callCount() >= 3, 'admin credentials must go through timingSafeEqual');
    restore();
});

test('credential checks reject wrong, different-length and non-string input without throwing', async () => {
    const restore = loadUtils(ENV);
    const utils = require(UTILS_PATH);

    assert.equal(await utils.isAdmin('admin@example.com', 'admin', 'correct-horse-batter'), false);
    assert.equal(await utils.isAdmin('admin@example.com', 'admin', 'x'), false);
    assert.equal(await utils.isAdmin('admin@example.com', 'admin', undefined), false);
    restore();
});

test('isDemo matches the demo email whatever the current username or password', (t) => {
    const restore = loadUtils(ENV);
    t.after(restore);
    const utils = require(UTILS_PATH);

    assert.equal(utils.isDemo('demo@example.com', 'renamed', 'changed-password'), true);
    assert.equal(utils.isDemo('Demo@Example.com'), true);
    assert.equal(utils.isDemo('user@example.com'), false);
    assert.equal(utils.isDemo(undefined), false);
});

test('isAdmin denies a deactivated admin account', async (t) => {
    const restore = loadUtils(ENV, [
        { email: 'mallory@example.com', username: 'mallory', role: 'admin', active: false },
        { email: 'alice@example.com', username: 'alice', role: 'admin', active: true },
    ]);
    t.after(restore);
    const utils = require(UTILS_PATH);

    assert.equal(await utils.isAdmin('mallory@example.com', 'mallory', ''), false);
    assert.equal(await utils.isAdmin('alice@example.com', 'alice', ''), true);
});

test('isValidPassword accepts any symbol and password-manager lengths within the bcrypt limit', (t) => {
    const restore = loadUtils(ENV);
    t.after(restore);
    const { isValidPassword } = require(UTILS_PATH);

    for (const password of ['Test@123', 'Abc-def-123', 'My pass 1A', 'Kx9.Lm2;Qr', `Aa1-${'x'.repeat(60)}`]) {
        assert.equal(isValidPassword(password), true, password);
    }
    assert.match(isValidPassword('Aa1-x'), /minimum/);
    assert.match(isValidPassword(`Aa1-${'x'.repeat(61)}`), /maximum/);
    assert.match(isValidPassword(`Aa1-${'é'.repeat(40)}`), /maximum/);
    assert.match(isValidPassword('Password123'), /symbol/);
});
