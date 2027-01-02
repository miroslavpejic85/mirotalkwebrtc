'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

process.env.JWT_KEY = process.env.JWT_KEY || 'two-factor-test-key';

const twoFactor = require('../backend/lib/twoFactor');

const CONTROLLER_PATH = path.resolve(__dirname, '../backend/controllers/twoFactor.js');
const USER_PATH = path.resolve(__dirname, '../backend/models/users.js');
const LOGIN_SESSION_PATH = path.resolve(__dirname, '../backend/common/loginSession.js');
const UTILS_PATH = path.resolve(__dirname, '../backend/common/utils.js');
const BCRYPT_PATH = require.resolve('bcryptjs');

// RFC 6238 appendix B secret ("12345678901234567890"), 6-digit truncation of the SHA-1 vectors.
const RFC_SECRET = twoFactor.base32Encode(Buffer.from('12345678901234567890'));

test('TOTP matches the RFC 6238 SHA-1 test vectors', () => {
    assert.equal(RFC_SECRET, 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
    assert.equal(twoFactor.totp(RFC_SECRET, twoFactor.currentStep(59 * 1000)), '287082');
    assert.equal(twoFactor.totp(RFC_SECRET, twoFactor.currentStep(1111111109 * 1000)), '081804');
    assert.equal(twoFactor.totp(RFC_SECRET, twoFactor.currentStep(1234567890 * 1000)), '005924');
});

test('a code is accepted within one step of drift and never twice', () => {
    const now = 1234567890 * 1000;
    const step = twoFactor.currentStep(now);
    const code = twoFactor.totp(RFC_SECRET, step);

    assert.equal(twoFactor.verifyTotp(RFC_SECRET, code, undefined, now), step);
    assert.equal(twoFactor.verifyTotp(RFC_SECRET, '005 924', undefined, now), step);
    assert.equal(twoFactor.verifyTotp(RFC_SECRET, twoFactor.totp(RFC_SECRET, step - 1), undefined, now), step - 1);
    assert.equal(twoFactor.verifyTotp(RFC_SECRET, twoFactor.totp(RFC_SECRET, step - 2), undefined, now), null);
    assert.equal(twoFactor.verifyTotp(RFC_SECRET, code, step, now), null);
    assert.equal(twoFactor.verifyTotp(RFC_SECRET, '12345', undefined, now), null);
});

test('backup codes are unique, hashed, and accepted in any case or spacing', () => {
    const { codes, hashes } = twoFactor.generateBackupCodes();

    assert.equal(new Set(codes).size, 10);
    assert.match(codes[0], /^[a-z0-9]{4}-[a-z0-9]{4}$/);
    assert.ok(hashes.every((hash) => /^[a-f0-9]{64}$/.test(hash) && !codes.includes(hash)));
    assert.equal(twoFactor.hashBackupCode(codes[0].toUpperCase().replace('-', ' ')), hashes[0]);
    assert.equal(twoFactor.hashBackupCode('short'), null);
});

test('sign-in challenges expire and cannot be forged', (t) => {
    const challenge = twoFactor.createChallenge({ userId: 'user_1', sessionVersion: 2, setup: true });

    assert.deepEqual(twoFactor.readChallenge(challenge), {
        userId: 'user_1',
        sessionVersion: 2,
        admin: false,
        setup: true,
    });
    assert.equal(twoFactor.readChallenge(`${challenge.slice(0, -2)}AA`), null);
    t.mock.timers.enable({ apis: ['Date'], now: Date.now() + 5 * 60000 + 1 });
    assert.equal(twoFactor.readChallenge(challenge), null);
});

function applyUpdate(doc, update) {
    for (const [field, value] of Object.entries(update.$inc || {})) doc[field] = (doc[field] || 0) + value;
    Object.assign(doc, update.$set || {});
    for (const field of Object.keys(update.$unset || {})) delete doc[field];
    for (const [field, value] of Object.entries(update.$pull || {})) {
        doc[field] = (doc[field] || []).filter((item) => item !== value);
    }
}

function matches(doc, filter) {
    return Object.entries(filter).every(([field, value]) => {
        if (field === '_id') return true;
        if (field === '$or') return value.some((option) => matches(doc, option));
        if (value && value.$not) return !matches(doc, { [field]: value.$not });
        if (value && value.$gt !== undefined) return doc[field] > value.$gt;
        if (value && value.$gte !== undefined) return doc[field] >= value.$gte;
        if (value && value.$exists === false) return doc[field] === undefined;
        if (value && value.$lt !== undefined) return doc[field] < value.$lt;
        return Array.isArray(doc[field]) ? doc[field].includes(value) : doc[field] === value;
    });
}

function loadController(doc, { snapshot = false } = {}) {
    const sessions = [];
    const User = {
        // A new copy per request, like a real query.
        findById: () => ({ select: async () => (snapshot ? { ...doc } : doc) }),
        async updateOne(filter, update) {
            if (!matches(doc, filter)) return { modifiedCount: 0 };
            applyUpdate(doc, update);
            return { modifiedCount: 1 };
        },
    };
    const replacements = new Map([
        [USER_PATH, User],
        [BCRYPT_PATH, { compare: async () => true }],
        [
            UTILS_PATH,
            { isAdmin: async () => false, isEnvAdmin: (email, username, password) => password === 'env-admin' },
        ],
        [
            LOGIN_SESSION_PATH,
            {
                revokeAllSessions: (user) => {
                    user.sessionVersion = (user.sessionVersion || 0) + 1;
                },
                issueLoginSession: async (res, user) => {
                    sessions.push(user);
                    return { _id: user._id, token: 'session-token' };
                },
            },
        ],
    ]);
    const previous = new Map();
    for (const [modulePath, exports] of replacements) {
        previous.set(modulePath, require.cache[modulePath]);
        require.cache[modulePath] = { id: modulePath, filename: modulePath, loaded: true, exports };
    }
    delete require.cache[CONTROLLER_PATH];
    const controller = require(CONTROLLER_PATH);
    return {
        controller,
        sessions,
        cleanup() {
            delete require.cache[CONTROLLER_PATH];
            for (const [modulePath, cached] of previous) {
                if (cached) require.cache[modulePath] = cached;
                else delete require.cache[modulePath];
            }
        },
    };
}

function response() {
    return {
        statusCode: 200,
        status(code) {
            this.statusCode = code;
            return this;
        },
        json(body) {
            this.body = body;
            return this;
        },
    };
}

function enabledUser(overrides = {}) {
    const secret = twoFactor.generateSecret();
    const { codes, hashes } = twoFactor.generateBackupCodes();
    return {
        secret,
        codes,
        doc: {
            _id: 'user_1',
            email: 'host@example.com',
            username: 'host',
            password: 'hash',
            active: true,
            role: 'guest',
            twoFactorEnabled: true,
            twoFactorSecret: twoFactor.encryptSecret(secret),
            twoFactorBackupCodes: hashes,
            ...overrides,
        },
    };
}

test('login gate replaces the session with a challenge when two-factor sign-in is on', async (t) => {
    const { doc } = enabledUser();
    const harness = loadController(doc);
    t.after(harness.cleanup);

    const gate = await harness.controller.loginGate(doc, 'password');

    assert.equal(gate.twoFactorRequired, true);
    assert.equal(twoFactor.readChallenge(gate.challenge).userId, 'user_1');
    assert.equal(await harness.controller.loginGate({ ...doc, twoFactorEnabled: false }, 'password'), null);
});

test('second step signs in once per code and consumes backup codes', async (t) => {
    const { doc, secret, codes } = enabledUser();
    const harness = loadController(doc);
    t.after(harness.cleanup);
    const challenge = twoFactor.createChallenge({ userId: 'user_1' });
    const code = twoFactor.totp(secret, twoFactor.currentStep());

    const first = response();
    await harness.controller.verifyLogin({ body: { challenge, code } }, first);
    const replay = response();
    await harness.controller.verifyLogin({ body: { challenge, code } }, replay);
    const backup = response();
    await harness.controller.verifyLogin({ body: { challenge, code: codes[0] } }, backup);
    const backupReplay = response();
    await harness.controller.verifyLogin({ body: { challenge, code: codes[0] } }, backupReplay);

    assert.equal(first.statusCode, 200);
    assert.equal(first.body.token, 'session-token');
    assert.equal(replay.statusCode, 401);
    assert.equal(backup.statusCode, 200);
    assert.equal(backup.body.backupCodesRemaining, 9);
    assert.equal(backupReplay.statusCode, 401);
    assert.equal(harness.sessions.length, 2);
});

test('a challenge ends when the password changes and remembers the .env admin', async (t) => {
    const { doc, secret } = enabledUser({ sessionVersion: 1 });
    const harness = loadController(doc);
    t.after(harness.cleanup);
    const verify = async (challenge, code) => {
        const res = response();
        await harness.controller.verifyLogin({ body: { challenge, code } }, res);
        return res;
    };

    const old = await harness.controller.loginGate(doc, 'password');
    doc.sessionVersion = 2;
    const expired = await verify(old.challenge, twoFactor.totp(secret, twoFactor.currentStep()));
    assert.equal(expired.body.code, 'TWO_FACTOR_EXPIRED');

    const user = await harness.controller.loginGate(doc, 'password');
    await verify(user.challenge, twoFactor.totp(secret, twoFactor.currentStep() - 1));
    assert.equal(doc.role, 'guest');

    const admin = await harness.controller.loginGate(doc, 'env-admin');
    assert.equal((await verify(admin.challenge, twoFactor.totp(secret, twoFactor.currentStep()))).statusCode, 200);
    assert.equal(doc.role, 'admin');
});

test('five wrong codes lock two-factor sign-in, even for a correct code', async (t) => {
    const { doc, secret } = enabledUser();
    const harness = loadController(doc);
    t.after(harness.cleanup);
    const challenge = twoFactor.createChallenge({ userId: 'user_1' });

    for (let attempt = 0; attempt < 5; attempt++) {
        const res = response();
        await harness.controller.verifyLogin({ body: { challenge, code: '000000' } }, res);
        assert.equal(res.statusCode, 401);
    }
    const locked = response();
    await harness.controller.verifyLogin(
        { body: { challenge, code: twoFactor.totp(secret, twoFactor.currentStep()) } },
        locked
    );

    assert.equal(locked.statusCode, 429);
    assert.equal(locked.body.code, 'TWO_FACTOR_LOCKED');
    assert.equal(harness.sessions.length, 0);
});

test('parallel wrong codes cannot get more than five tries', async (t) => {
    const { doc } = enabledUser();
    const harness = loadController(doc, { snapshot: true });
    t.after(harness.cleanup);
    const challenge = twoFactor.createChallenge({ userId: 'user_1' });

    const results = await Promise.all(
        Array.from({ length: 40 }, async () => {
            const res = response();
            await harness.controller.verifyLogin({ body: { challenge, code: '000000' } }, res);
            return res.statusCode;
        })
    );

    assert.equal(results.filter((status) => status === 401).length, 5);
    assert.equal(results.filter((status) => status === 429).length, 35);
    assert.ok(doc.twoFactorLockedUntil > new Date());
});

test('turning on two-factor sign-in ends the other sessions and renews the current one', async (t) => {
    const secret = twoFactor.generateSecret();
    const { doc } = enabledUser({
        twoFactorEnabled: false,
        twoFactorSecret: undefined,
        twoFactorPendingSecret: twoFactor.encryptSecret(secret),
        sessionVersion: 3,
    });
    const harness = loadController(doc);
    t.after(harness.cleanup);
    const res = response();

    await harness.controller.enable(
        {
            user: { userId: 'user_1' },
            body: { code: twoFactor.totp(secret, twoFactor.currentStep()) },
        },
        res
    );

    assert.equal(res.body.enabled, true);
    assert.equal(res.body.token, 'session-token');
    assert.equal(doc.sessionVersion, 4);
});

test('required admin setup enables two-factor sign-in and returns backup codes once', async (t) => {
    const previous = process.env.ADMIN_REQUIRE_2FA;
    process.env.ADMIN_REQUIRE_2FA = 'true';
    t.after(() => {
        if (previous === undefined) delete process.env.ADMIN_REQUIRE_2FA;
        else process.env.ADMIN_REQUIRE_2FA = previous;
    });
    const doc = {
        _id: 'admin_1',
        email: 'admin@example.com',
        username: 'admin',
        password: 'hash',
        active: true,
        role: 'admin',
    };
    const harness = loadController(doc);
    t.after(harness.cleanup);

    const gate = await harness.controller.loginGate(doc, 'password');
    const res = response();
    await harness.controller.verifyLogin(
        { body: { challenge: gate.challenge, code: twoFactor.totp(gate.secret, twoFactor.currentStep()) } },
        res
    );

    assert.equal(gate.twoFactorSetupRequired, true);
    assert.match(gate.otpauthUrl, /^otpauth:\/\/totp\//);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.backupCodes.length, 10);
    assert.equal(doc.twoFactorEnabled, true);
    assert.equal(twoFactor.decryptSecret(doc.twoFactorSecret), gate.secret);
    assert.equal(doc.twoFactorPendingSecret, undefined);
});
