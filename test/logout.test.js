'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { i18nGlobals } = require('./helpers/i18n');

const read = (file) => fs.readFileSync(path.join(__dirname, '../frontend/js', file), 'utf8');

function extract(file, pattern) {
    const match = read(file).match(pattern);
    assert.ok(match, `${pattern} not found in ${file}`);
    return match[0];
}

function extractFunction(file, name) {
    return extract(file, new RegExp(`^function ${name}\\([\\s\\S]*?^}`, 'm'));
}

function loadPage({ search = '' } = {}) {
    const values = { userToken: 'session-token', userId: '1' };
    const context = {
        ...i18nGlobals(),
        URLSearchParams,
        document: { title: '' },
        window: {
            localStorage: {},
            sessionStorage: { ...values, removeItem: (key) => delete context.window.sessionStorage[key] },
            location: { search, href: '/client' },
            history: { replaceState() {} },
        },
        Swal: { fire: async () => ({ isConfirmed: true }) },
        console: { log() {} },
        PLAN_NAMES: {},
        focusAuthCard() {},
        showPendingPlanHint() {},
    };
    vm.createContext(context);
    vm.runInContext(read('api.js'), context);
    context.userDelete = async () => ({});
    return context;
}

function assertSignedOut(context, signedOut) {
    assert.equal('userToken' in context.window.sessionStorage, !signedOut);
    assert.equal('userId' in context.window.sessionStorage, !signedOut);
    assert.equal(vm.runInContext(`'x-access-token' in headers`, context), !signedOut);
}

for (const [name, action] of [
    ['log out', `confirmLogout('/logout')`],
    ['delete account', 'delMyAccount()'],
]) {
    test(`dashboard ${name} drops the stored token before leaving`, async () => {
        const context = loadPage();
        const functions = ['confirmLogout', 'logout', 'delMyAccount', 'openURL'];
        vm.runInContext(functions.map((fn) => extractFunction('client.js', fn)).join('\n'), context);
        vm.runInContext(action, context);
        await new Promise(setImmediate);
        assertSignedOut(context, true);
        assert.equal(context.window.location.href, '/logout');
    });
}

for (const [search, signedOut] of [
    ['', true],
    ['?signup=1', false],
]) {
    test(`sign-in page ${signedOut ? 'drops' : 'keeps'} a leftover token (/${search})`, () => {
        const context = loadPage({ search });
        vm.runInContext(extract('home.js', /^\(function handleAuthDeepLink\(\)[\s\S]*?^}\)\(\);/m), context);
        assertSignedOut(context, signedOut);
    });
}
