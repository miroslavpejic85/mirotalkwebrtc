'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const AUTH_PATH = path.resolve(__dirname, '../backend/middleware/auth.js');
const UTILS_PATH = path.resolve(__dirname, '../backend/common/utils.js');
const OIDC_PATH = path.resolve(__dirname, '../backend/middleware/oidc.js');
const USER_PATH = path.resolve(__dirname, '../backend/models/users.js');

function loadAuth(
    tokenDecode = () => {
        throw new Error('Invalid token');
    },
    findUser = (identity) => ({ _id: 'user_1', email: identity.email, username: identity.username }),
    oidcEnabled = false
) {
    const previousUtils = require.cache[UTILS_PATH];
    const previousOidc = require.cache[OIDC_PATH];
    const previousUser = require.cache[USER_PATH];
    require.cache[USER_PATH] = {
        id: USER_PATH,
        filename: USER_PATH,
        loaded: true,
        exports: {
            findOne: (identity) => {
                const user = findUser(identity);
                const query = Promise.resolve(user);
                query.select = async () => user;
                return query;
            },
        },
    };

    require.cache[UTILS_PATH] = {
        id: UTILS_PATH,
        filename: UTILS_PATH,
        loaded: true,
        exports: {
            tokenDecode,
        },
    };
    require.cache[OIDC_PATH] = {
        id: OIDC_PATH,
        filename: OIDC_PATH,
        loaded: true,
        exports: { isOidcEnabled: () => oidcEnabled },
    };

    delete require.cache[AUTH_PATH];
    const auth = require(AUTH_PATH);

    return {
        auth,
        cleanup() {
            delete require.cache[AUTH_PATH];
            if (previousUtils) require.cache[UTILS_PATH] = previousUtils;
            else delete require.cache[UTILS_PATH];
            if (previousOidc) require.cache[OIDC_PATH] = previousOidc;
            else delete require.cache[OIDC_PATH];
            if (previousUser) require.cache[USER_PATH] = previousUser;
            else delete require.cache[USER_PATH];
        },
    };
}

function createResponse() {
    return {
        statusCode: 200,
        body: undefined,
        redirectedTo: undefined,
        status(code) {
            this.statusCode = code;
            return this;
        },
        json(body) {
            this.body = body;
            return this;
        },
        redirect(url) {
            this.redirectedTo = url;
            return this;
        },
    };
}

test('API request with an invalid token returns JSON instead of redirecting', async (t) => {
    const harness = loadAuth();
    t.after(harness.cleanup);
    const res = createResponse();

    await harness.auth(
        {
            path: '/stripe/checkout',
            originalUrl: '/api/v1/stripe/checkout',
            body: {},
            query: {},
            headers: { 'x-access-token': 'undefined' },
            accepts: () => 'html',
        },
        res,
        () => assert.fail('next must not be called')
    );

    assert.equal(res.statusCode, 401);
    assert.deepEqual(res.body, { message: 'Token invalid or expired' });
    assert.equal(res.redirectedTo, undefined);
});

test('HTML page request with an invalid token still redirects to login', async (t) => {
    const harness = loadAuth();
    t.after(harness.cleanup);
    const res = createResponse();

    await harness.auth(
        {
            path: '/client',
            originalUrl: '/client',
            body: {},
            query: {},
            headers: { 'x-access-token': 'undefined' },
            accepts: () => 'html',
        },
        res,
        () => assert.fail('next must not be called')
    );

    assert.equal(res.redirectedTo, '/');
    assert.equal(res.body, undefined);
});

test('HTML page request accepts the authentication cookie', async (t) => {
    const decodedUser = { email: 'user@example.com', username: 'user' };
    const harness = loadAuth((token) => {
        assert.equal(token, 'valid-cookie-token');
        return decodedUser;
    });
    t.after(harness.cleanup);
    const res = createResponse();
    let nextCalled = false;
    const req = {
        path: '/client',
        originalUrl: '/client',
        body: {},
        query: {},
        headers: {},
        cookies: { mirotalk_auth: 'valid-cookie-token' },
        accepts: () => 'html',
    };

    await harness.auth(req, res, () => {
        nextCalled = true;
    });

    assert.equal(nextCalled, true);
    assert.deepEqual(req.user, { ...decodedUser, userId: 'user_1' });
    assert.equal(res.redirectedTo, undefined);
});

test('a session token in the URL is ignored', async (t) => {
    const harness = loadAuth(() => assert.fail('the URL token must not be read'));
    t.after(harness.cleanup);
    const res = createResponse();

    await harness.auth(
        { originalUrl: '/client?token=valid', query: { token: 'valid' }, headers: {}, accepts: () => 'html' },
        res,
        () => assert.fail('next must not be called')
    );

    assert.equal(res.redirectedTo, '/');
});

test('the session cookie is Secure on HTTPS only, so plain HTTP installs can sign in', (t) => {
    const { setAuthCookie, clearAuthCookie } = require('../backend/common/authCookie');
    const previous = { SERVER_URL: process.env.SERVER_URL, NODE_ENV: process.env.NODE_ENV };
    t.after(() => {
        for (const [name, value] of Object.entries(previous)) {
            if (value === undefined) delete process.env[name];
            else process.env[name] = value;
        }
    });
    process.env.NODE_ENV = 'production';

    for (const [serverUrl, secureRequest, secure] of [
        ['http://192.168.1.10:9000', false, false],
        ['http://localhost:9000', true, true],
        ['https://meet.example.com', false, true],
    ]) {
        process.env.SERVER_URL = serverUrl;
        const options = [];
        const res = {
            req: { secure: secureRequest },
            cookie: (name, token, value) => options.push(value),
            clearCookie: (name, value) => options.push(value),
        };
        setAuthCookie(res, 'token');
        clearAuthCookie(res);
        const expected = { httpOnly: true, sameSite: 'lax', secure, path: '/' };
        assert.deepEqual(options, [expected, expected], `${serverUrl} secure=${secureRequest}`);
    }
});

function loadAuthCookie(t, allowedOrigins) {
    const paths = ['../backend/middleware/embedHeaders', '../backend/common/authCookie'].map(require.resolve);
    const previous = process.env.ALLOWED_EMBED_ORIGINS;
    const reset = () => paths.forEach((file) => delete require.cache[file]);
    reset();
    process.env.ALLOWED_EMBED_ORIGINS = allowedOrigins;
    t.after(() => {
        reset();
        if (previous === undefined) delete process.env.ALLOWED_EMBED_ORIGINS;
        else process.env.ALLOWED_EMBED_ORIGINS = previous;
    });
    return require('../backend/common/authCookie');
}

for (const [name, allowedOrigins, req, embedded] of [
    ['a listed site', 'https://partner.com', { secure: true, headers: { 'x-embedded': '1' } }, true],
    ['a listed site without HTTPS', 'https://partner.com', { secure: false, headers: { 'x-embedded': '1' } }, false],
    ['a normal page', 'https://partner.com', { secure: true, headers: {} }, false],
    ['no listed sites', '', { secure: true, headers: { 'x-embedded': '1' } }, false],
    ['only the same origin', "'self'", { secure: true, headers: { 'x-embedded': '1' } }, false],
]) {
    test(`signing in sets the iframe cookie only where it is allowed: ${name}`, (t) => {
        const previous = process.env.SERVER_URL;
        t.after(() => (previous === undefined ? delete process.env.SERVER_URL : (process.env.SERVER_URL = previous)));
        process.env.SERVER_URL = 'http://localhost:9000';
        const cookies = {};
        const { setAuthCookie } = loadAuthCookie(t, allowedOrigins);
        setAuthCookie({ req, cookie: (cookie, token, options) => (cookies[cookie] = options) }, 'token');

        assert.equal(cookies.mirotalk_auth.sameSite, 'lax');
        assert.equal('mirotalk_auth_embed' in cookies, embedded);
        if (embedded) {
            const { httpOnly, sameSite, secure, partitioned } = cookies.mirotalk_auth_embed;
            assert.deepEqual([httpOnly, sameSite, secure, partitioned], [true, 'none', true, true]);
        }
    });
}

test('the iframe cookie cannot be used by other sites to change data', (t) => {
    const { getAuthToken } = loadAuthCookie(t, 'https://partner.com');
    const token = (method, site, cookies = { mirotalk_auth_embed: 'embed' }) =>
        getAuthToken({ method, cookies, headers: site ? { 'sec-fetch-site': site } : {} });

    assert.equal(token('POST', 'same-origin'), 'embed');
    assert.equal(token('GET', 'cross-site'), 'embed');
    for (const site of ['cross-site', 'same-site', 'none', undefined]) {
        for (const method of ['POST', 'PATCH', 'DELETE']) assert.equal(token(method, site), undefined);
    }
    assert.equal(token('GET', 'same-origin', { mirotalk_auth: 'normal', mirotalk_auth_embed: 'embed' }), 'normal');
});

test('a session cookie changes data only for our own pages, while header tokens work from anywhere', (t) => {
    const { getAuthToken } = loadAuthCookie(t, '');
    const token = (method, site, headers = {}) =>
        getAuthToken({
            method,
            cookies: { mirotalk_auth: 'cookie' },
            headers: { ...(site && { 'sec-fetch-site': site }), ...headers },
        });

    for (const method of ['POST', 'PATCH', 'DELETE']) {
        // Without the header: plain HTTP installs and older browsers.
        for (const site of ['same-origin', 'none', undefined]) assert.equal(token(method, site), 'cookie');
        for (const site of ['same-site', 'cross-site']) {
            assert.equal(token(method, site), undefined);
            assert.equal(token(method, site, { authorization: 'Bearer api' }), 'Bearer api');
        }
    }
    assert.equal(token('GET', 'same-site'), 'cookie');
});

test('a token in the request body is ignored', (t) => {
    const { getAuthToken } = loadAuthCookie(t, '');
    const req = { method: 'POST', headers: {}, cookies: {}, body: { token: 'body' } };
    assert.equal(getAuthToken(req), undefined);
    assert.equal(getAuthToken({ ...req, headers: { 'x-access-token': 'header' } }), 'header');
});

test('the iframe cookie is ignored once no site is listed', (t) => {
    const { getAuthToken } = loadAuthCookie(t, '');
    assert.equal(getAuthToken({ method: 'GET', headers: {}, cookies: { mirotalk_auth_embed: 'embed' } }), undefined);
});

test('authentication rejects legacy tokens with mismatched email and username', async (t) => {
    const harness = loadAuth(
        () => ({ email: 'paid@example.com', username: 'attacker' }),
        (identity) => {
            assert.deepEqual(identity, { email: 'paid@example.com', username: 'attacker', active: true });
            return null;
        }
    );
    t.after(harness.cleanup);
    const res = createResponse();
    await harness.auth(
        { originalUrl: '/api/v1/stripe/billing', headers: { 'x-access-token': 'legacy-token' } },
        res,
        () => assert.fail('mismatched identity must not authenticate')
    );
    assert.equal(res.statusCode, 401);
});

test('authentication binds new tokens to an active database user ID', async (t) => {
    const harness = loadAuth(
        () => ({ userId: 'deleted-user', email: 'user@example.com', username: 'user' }),
        (identity) => {
            assert.equal(identity._id, 'deleted-user');
            assert.equal(identity.active, true);
            return null;
        }
    );
    t.after(harness.cleanup);
    const res = createResponse();
    await harness.auth({ originalUrl: '/api/v1/room', headers: { 'x-access-token': 'old-token' } }, res, () =>
        assert.fail('deleted or inactive user must not authenticate')
    );
    assert.equal(res.statusCode, 401);
});

test('ID-bound authentication uses canonical account data after a username change', async (t) => {
    const harness = loadAuth(
        () => ({ userId: 'user_1', email: 'user@example.com', username: 'old-name' }),
        (identity) => {
            assert.deepEqual(identity, { _id: 'user_1', active: true });
            return { _id: 'user_1', email: 'user@example.com', username: 'new-name' };
        }
    );
    t.after(harness.cleanup);
    const req = { originalUrl: '/api/v1/user/me', headers: { 'x-access-token': 'bound-token' } };
    await harness.auth(req, createResponse(), () => {});
    assert.equal(req.user.username, 'new-name');
});

test('OIDC authentication rejects an inactive database account', async (t) => {
    const harness = loadAuth(
        () => assert.fail('OIDC does not use JWT authentication'),
        () => ({ _id: 'user_1', email: 'user@example.com', username: 'user', active: false, save: async () => {} }),
        true
    );
    t.after(harness.cleanup);
    const res = createResponse();
    await harness.auth(
        {
            originalUrl: '/api/v1/room',
            oidc: { isAuthenticated: () => true, user: { email: 'user@example.com', email_verified: true } },
        },
        res,
        () => assert.fail('inactive OIDC account must not authenticate')
    );
    assert.equal(res.statusCode, 403);
});

test('an OIDC session cannot be used by another subdomain to change data', async (t) => {
    const account = { _id: 'user_1', email: 'user@example.com', username: 'user', active: true, save: async () => {} };
    const harness = loadAuth(undefined, () => account, true);
    t.after(harness.cleanup);
    const send = async (method, site) => {
        const res = createResponse();
        let allowed = false;
        await harness.auth(
            {
                method,
                originalUrl: '/api/v1/room',
                headers: { 'sec-fetch-site': site },
                oidc: { isAuthenticated: () => true, user: { email: account.email, email_verified: true } },
            },
            res,
            () => (allowed = true)
        );
        return allowed;
    };

    assert.equal(await send('POST', 'same-origin'), true);
    assert.equal(await send('GET', 'same-site'), true);
    assert.equal(await send('POST', 'same-site'), false);
});

test('OIDC authentication refuses an email the provider did not verify', async (t) => {
    const harness = loadAuth(undefined, () => assert.fail('an unverified email must not be looked up'), true);
    t.after(harness.cleanup);
    for (const claims of [{ email_verified: false }, {}]) {
        const res = createResponse();
        await harness.auth(
            {
                originalUrl: '/api/v1/room',
                oidc: { isAuthenticated: () => true, user: { email: 'victim@example.com', ...claims } },
            },
            res,
            () => assert.fail('unverified email must not authenticate')
        );
        assert.equal(res.statusCode, 403);
        assert.equal(res.body.code, 'OIDC_EMAIL_NOT_VERIFIED');
    }
});

test('authentication rejects sessions signed out by logout or a password change', async (t) => {
    const account = {
        _id: 'user_1',
        email: 'user@example.com',
        username: 'user',
        sessionVersion: 1,
        revokedSessions: [{ id: 'logged-out' }],
    };
    let session;
    const harness = loadAuth(
        () => ({ userId: 'user_1', email: 'user@example.com', username: 'user', ...session }),
        () => account
    );
    t.after(harness.cleanup);
    const signedIn = async (value) => {
        session = value;
        return !!(await harness.auth.getSignedInUser({ headers: {}, cookies: { mirotalk_auth: 'token' } }));
    };

    assert.equal(await signedIn({ sessionVersion: 1, sessionId: 'current' }), true);
    assert.equal(await signedIn({ sessionVersion: 1, sessionId: 'logged-out' }), false);
    assert.equal(await signedIn({ sessionId: 'before-password-change' }), false);
});

test('getSignedInUser returns the active account for a valid session cookie', async (t) => {
    const harness = loadAuth(() => ({ userId: 'user_1', email: 'user@example.com', username: 'user' }));
    t.after(harness.cleanup);

    const user = await harness.auth.getSignedInUser({ headers: {}, cookies: { mirotalk_auth: 'valid-cookie-token' } });

    assert.equal(user._id, 'user_1');
});

for (const [name, tokenDecode, findUser, req] of [
    ['no session', undefined, undefined, { headers: {}, cookies: {} }],
    ['an expired token', undefined, undefined, { headers: {}, cookies: { mirotalk_auth: 'expired' } }],
    [
        'an inactive account',
        () => ({ userId: 'user_1', email: 'user@example.com', username: 'user' }),
        () => null,
        { headers: {}, cookies: { mirotalk_auth: 'valid-cookie-token' } },
    ],
]) {
    test(`getSignedInUser returns null for ${name} so the home page never loops`, async (t) => {
        const harness = loadAuth(tokenDecode, findUser);
        t.after(harness.cleanup);

        assert.equal(await harness.auth.getSignedInUser(req), null);
    });
}
