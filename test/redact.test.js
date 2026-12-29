'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { redact } = require('../backend/common/redact');

test('credentials are masked at any depth without changing the original', () => {
    const body = { email: 'a@b.com', newPassword: 'x', nested: [{ api_secret_key: 'y', userToken: 'z', ok: 1 }] };

    assert.deepEqual(redact(body), {
        email: 'a@b.com',
        newPassword: '***',
        nested: [{ api_secret_key: '***', userToken: '***', ok: 1 }],
    });
    assert.equal(body.newPassword, 'x');
});

test('secrets inside URLs and text are masked', () => {
    const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJkYXRhIjoieCJ9.c2lnbmF0dXJl';
    for (const [text, expected] of [
        ['mongodb://root:p@ss@db:27017/x', 'mongodb://root:p@ss@db:27017/x'.replace('root:p@ss', '***')],
        ['/client/?token=abc&plan=yearly', '/client/?token=***&plan=yearly'],
        ['/api/v1/password/reset/verify/abc123', '/api/v1/password/reset/verify/***'],
        ['/api/v1/booking/cancel/abc123', '/api/v1/booking/cancel/***'],
        [`session ${jwt} ended`, 'session *** ended'],
        ['https://example.com:8080/a@b', 'https://example.com:8080/a@b'],
    ]) {
        assert.equal(redact(text), expected);
    }
});

test('errors keep message, code and stack but drop attached requests', () => {
    const error = Object.assign(new Error('connect mongodb://u:p@db failed'), {
        code: 'ECONNREFUSED',
        config: { data: '{"password":"plain"}' },
    });
    const logged = redact(error);

    assert.ok(logged instanceof Error);
    assert.equal(logged.message, 'connect mongodb://***@db failed');
    assert.equal(logged.code, 'ECONNREFUSED');
    assert.equal(logged.config, undefined);
    assert.equal(JSON.parse(JSON.stringify(logged)).message, logged.message);
});

test('errors with their own name property are logged, and a failing getter never throws', () => {
    const named = Object.assign(new Error('bad'), { name: 'JsonWebTokenError' });
    assert.equal(redact(named).name, 'JsonWebTokenError');

    const hostile = Object.defineProperty({}, 'x', {
        enumerable: true,
        get: () => {
            throw new Error('boom');
        },
    });
    assert.match(redact(hostile), /Unable to log/);
});

test('circular data and hostile long strings do not block logging', () => {
    const circular = { name: 'x' };
    circular.self = circular;
    assert.equal(redact(circular).self, '[Circular]');

    const started = Date.now();
    for (const text of ['?', 'a', '-eyJ', '?token', 'a://']) redact(text.repeat(20000));
    assert.ok(Date.now() - started < 1000);
});
