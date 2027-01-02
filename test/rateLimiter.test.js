'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const express = require('express');
const trustProxy = require('../backend/config/trustProxy');

const LIMITER_PATH = path.resolve(__dirname, '../backend/middleware/rateLimiter.js');

async function start(t, trust = trustProxy('')) {
    const previous = process.env.USER_MAX_LOGIN_ATTEMPTS;
    process.env.USER_MAX_LOGIN_ATTEMPTS = '5';
    delete require.cache[LIMITER_PATH];
    const limiters = require(LIMITER_PATH);
    delete require.cache[LIMITER_PATH];
    if (previous === undefined) delete process.env.USER_MAX_LOGIN_ATTEMPTS;
    else process.env.USER_MAX_LOGIN_ATTEMPTS = previous;

    const app = express();
    app.set('trust proxy', trust);
    app.use(express.json());
    const reply = (req, res) => {
        res.locals.attendeesNotified = !!req.body.notify;
        res.status(req.body.status || 200).json({});
    };
    app.post('/login', limiters.loginLimiter, reply);
    app.post('/register', limiters.registrationLimiter, reply);
    app.post('/reset', limiters.passwordResetLimiter, reply);
    app.post('/book', limiters.guestBookingLimiter, reply);
    app.post('/room', limiters.roomUpdateLimiter, reply);
    const server = await new Promise((resolve) => {
        const instance = app.listen(0, '127.0.0.1', () => resolve(instance));
    });
    t.after(() => server.close());
    return async (route, body = {}, forwardedFor) => {
        const response = await fetch(`http://127.0.0.1:${server.address().port}${route}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', ...(forwardedFor && { 'X-Forwarded-For': forwardedFor }) },
            body: JSON.stringify(body),
        });
        return response.status;
    };
}

async function repeat(count, action) {
    const statuses = [];
    for (let index = 0; index < count; index++) statuses.push(await action(index));
    return statuses;
}

test('a forged X-Forwarded-For does not reset the limits', async (t) => {
    // The proxy appends the real address, so only the last entry can be trusted.
    const behindProxy = await start(t);
    const viaProxy = await repeat(11, (index) => behindProxy('/register', {}, `198.51.100.${index}, 203.0.113.9`));
    assert.equal(viaProxy.at(-1), 429);

    const direct = await start(t, false);
    const viaHeader = await repeat(11, (index) => direct('/register', {}, `198.51.100.${index}`));
    assert.equal(viaHeader.at(-1), 429);
});

test('failed logins from a stranger do not lock the owner out', async (t) => {
    const send = await start(t);
    const login = (status, ip) => send('/login', { email: 'user@example.com', username: 'user', status }, ip);

    const attacker = await repeat(6, () => login(401, '203.0.113.1'));
    assert.deepEqual(attacker, [401, 401, 401, 401, 401, 429]);
    assert.equal(await login(200, '203.0.113.2'), 200);
});

test('one account is still protected against guessing from many addresses', async (t) => {
    const send = await start(t);
    const statuses = await repeat(101, (index) =>
        send('/login', { email: 'user@example.com', username: 'user', status: 401 }, `203.0.${index}.1`)
    );
    assert.equal(statuses[99], 401);
    assert.equal(statuses[100], 429);
});

test('spelling variants of an email share one limit', async (t) => {
    const send = await start(t);
    const resets = await repeat(6, (index) =>
        send('/reset', { email: index % 2 ? 'User@Example.com' : ' user@example.com' })
    );
    assert.equal(resets.at(-1), 429);

    const emails = ['v.ictim@gmail.com', 'victim+1@gmail.com', 'VICTIM@googlemail.com', 'vic.tim+2@gmail.com'];
    await repeat(4, (index) => send('/book', { email: emails[index] }));
    assert.equal(await send('/book', { email: 'victim@gmail.com', status: 409 }), 409);
    assert.equal(await send('/book', { email: 'victim@gmail.com' }), 200);
    assert.equal(await send('/book', { email: 'victim@gmail.com' }), 429);
    assert.equal(await send('/book', { email: 'other@gmail.com' }), 200);
});

test('one address cannot ask password resets for many emails, nor use up their own limit', async (t) => {
    const send = await start(t);
    const reset = (email, ip) => send('/reset', { email }, ip);
    const scan = await repeat(21, (index) => reset(`user${index}@example.com`, '203.0.113.1'));
    assert.equal(scan[19], 200);
    assert.equal(scan[20], 429);

    await repeat(5, () => reset('victim@example.com', '203.0.113.1'));
    assert.equal(await reset('victim@example.com', '203.0.113.2'), 200);
});

test('only room edits that email attendees count toward the update limit', async (t) => {
    const send = await start(t);
    assert.ok((await repeat(25, () => send('/room'))).every((status) => status === 200));
    const notifying = await repeat(21, () => send('/room', { notify: true }));
    assert.equal(notifying[19], 200);
    assert.equal(notifying[20], 429);
});

test('TRUST_PROXY accepts hops, addresses and false, but never trusts everyone', () => {
    assert.equal(trustProxy('2'), 2);
    assert.equal(trustProxy('false'), false);
    assert.equal(trustProxy('true'), 1);
    assert.equal(trustProxy('10.0.0.1, 10.0.0.2'), '10.0.0.1, 10.0.0.2');
});
