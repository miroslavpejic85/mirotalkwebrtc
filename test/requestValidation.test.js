'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const express = require('express');

process.env.USER_MAX_LOGIN_ATTEMPTS = '100';

const backend = (file) => path.resolve(__dirname, '../backend', file);
const reached = (req, res) => res.status(200).json({ reached: true });
const pass = (req, res, next) => next();
const controller = new Proxy({}, { get: () => reached });

const MOCKS = {
    'middleware/auth.js': (req, res, next) =>
        req.headers['x-anonymous'] ? res.status(401).json({ message: 'Token invalid or expired' }) : next(),
    'middleware/admin.js': pass,
    'middleware/api.js': pass,
    'middleware/saas.js': { requireSubscription: pass, requirePaidSubscription: pass },
    'controllers/users.js': controller,
    'controllers/twoFactor.js': controller,
    'controllers/rooms.js': controller,
    'controllers/invitations.js': controller,
    'controllers/events.js': controller,
    'controllers/bookings.js': controller,
    'controllers/calendarSync.js': controller,
    'controllers/token.js': controller,
};

const VALID_ID = '6a4377500000000000000001';
const MALFORMED_ID = '6a437750000000000000000001';
const LOGIN = { email: 'user@example.com', username: 'user', password: 'Test@123' };
const OPERATOR = { $ne: null };

let server;
let base;

test.before(async () => {
    for (const [file, exports] of Object.entries(MOCKS)) {
        const filename = backend(file);
        require.cache[filename] = { id: filename, filename, loaded: true, exports };
    }
    const app = express();
    app.use(express.json());
    for (const route of ['room', 'token', 'users', 'password', 'booking', 'events']) {
        app.use(require(backend(`routes/${route}.js`)));
    }
    app.use((err, req, res, next) => res.status(500).json({ message: err.message }));
    await new Promise((resolve) => (server = app.listen(0, '127.0.0.1', resolve)));
    base = `http://127.0.0.1:${server.address().port}`;
});

test.after(() => server.close());

async function send(method, url, body, headers = {}) {
    const response = await fetch(base + url, {
        method,
        headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers },
        body: body && JSON.stringify(body),
    });
    return { status: response.status, body: await response.json() };
}

test('non-string fields are rejected before they reach validation or a query', async () => {
    const requests = [
        ['/user/login', { ...LOGIN, password: OPERATOR }, 'password'],
        ['/user/login', { ...LOGIN, username: OPERATOR }, 'username'],
        ['/user/login', { ...LOGIN, email: [LOGIN.email] }, 'email'],
        ['/user/isAuth', { ...LOGIN, username: OPERATOR }, 'username'],
        ['/user/isRoomAllowed', { username: OPERATOR, room: 'test' }, 'username'],
        ['/user/roomsAllowed', { email: OPERATOR }, 'email'],
        ['/room/exists', { room: OPERATOR }, 'room'],
        ['/password/reset/request', { email: OPERATOR }, 'email'],
        ['/password/reset/confirm', { token: OPERATOR, password: 'Test@123' }, 'token'],
        ['/password/change', { currentPassword: OPERATOR, newPassword: 'Test@123' }, 'currentPassword'],
    ];
    for (const [url, body, field] of requests) {
        const result = await send('POST', url, body);
        assert.equal(result.status, 400, url);
        assert.equal(result.body.message, `The ${field} field must be a string`, url);
    }
});

test('valid, partial and empty bodies still reach the controller', async () => {
    assert.equal((await send('POST', '/user/login', LOGIN)).body.reached, true);
    assert.equal((await send('POST', '/user/isAuth', { email: 'user', password: 'x' })).body.reached, true);
    assert.equal((await send('PATCH', `/room/${VALID_ID}`, { phone: null, tag: '' })).body.reached, true);
    assert.equal((await send('GET', '/token/SFU/token')).body.reached, true);
});

test('malformed ids are rejected on every id route, valid ids pass', async () => {
    const routes = [
        ['GET', '/user/:id'],
        ['PATCH', '/user/:id'],
        ['DELETE', '/user/:id'],
        ['POST', '/user/:id/2fa/reset'],
        ['GET', '/room/:id'],
        ['PATCH', '/room/:id'],
        ['DELETE', '/room/:id'],
        ['POST', '/room/:id/recurring'],
        ['POST', '/room/:id/reminder'],
        ['GET', '/room/:id/invitations'],
        ['PATCH', '/room/:id/attendee-status'],
        ['PATCH', '/events/:id'],
        ['DELETE', '/events/:id'],
        ['PATCH', '/booking/event-types/:id'],
        ['DELETE', '/booking/event-types/:id'],
        ['DELETE', '/booking/manage/:id'],
    ];
    for (const [method, route] of routes) {
        const malformed = await send(method, route.replace(':id', MALFORMED_ID));
        assert.deepEqual(malformed, { status: 400, body: { message: 'Invalid id' } }, `${method} ${route}`);
        const valid = await send(method, route.replace(':id', VALID_ID));
        assert.equal(valid.body.reached, true, `${method} ${route}`);
    }
});

test('authentication is checked before the id format', async () => {
    const result = await send('GET', `/user/${MALFORMED_ID}`, undefined, { 'x-anonymous': '1' });
    assert.equal(result.status, 401);
});
