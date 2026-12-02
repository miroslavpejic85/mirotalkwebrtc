'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { encryptPayload, decryptPayload } = require('../backend/common/tokenPayload');

const key = 'token-payload-test-key-0123456789abcdef';
const payload = JSON.stringify({ username: 'user', email: 'user@example.com', password: 'pass' });

test('round-trips the payload', () => {
    assert.equal(decryptPayload(encryptPayload(payload, key), key), payload);
});

test('uses a fresh IV per call', () => {
    assert.notEqual(encryptPayload(payload, key), encryptPayload(payload, key));
});

test('rejects a payload encrypted with another key', () => {
    assert.throws(() => decryptPayload(encryptPayload(payload, 'another-key-0123456789abcdefghij'), key));
});

test('rejects a tampered payload', () => {
    const buf = Buffer.from(encryptPayload(payload, key), 'base64url');
    buf[buf.length - 1] ^= 0x01;
    assert.throws(() => decryptPayload(buf.toString('base64url'), key));
});

test('rejects a truncated payload', () => {
    assert.throws(() => decryptPayload('abc', key));
});
