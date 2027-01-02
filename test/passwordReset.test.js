'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const express = require('express');

process.env.JWT_KEY = process.env.JWT_KEY || 'password-reset-test';

const backend = (file) => path.resolve(__dirname, '../backend', file);
const User = require(backend('models/users.js'));
const mail = { sendPasswordResetEmail: null, sendPasswordChangeConfirmation: async () => {} };
require.cache[backend('lib/nodemailer.js')] = {
    id: backend('lib/nodemailer.js'),
    filename: backend('lib/nodemailer.js'),
    loaded: true,
    exports: {
        ...mail,
        sendPasswordResetEmail: (...args) => mail.sendPasswordResetEmail(...args),
    },
};

async function start(t, user) {
    const app = express();
    app.use(express.json());
    app.use(require(backend('routes/password.js')));
    const server = await new Promise((resolve) => {
        const instance = app.listen(0, '127.0.0.1', () => resolve(instance));
    });
    t.after(() => server.close());
    t.mock.method(User, 'findOne', async ({ email }) => (email === user.email ? user : null));
    return async (email) => {
        const response = await fetch(`http://127.0.0.1:${server.address().port}/password/reset/request`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email }),
        });
        return { status: response.status, body: await response.json() };
    };
}

test('a reset request answers the same with and without an account, without waiting for the email', async (t) => {
    const user = { _id: '1', email: 'user@example.com', username: 'user', save: async () => {} };
    const request = await start(t, user);
    let finishSending;
    const sent = new Promise((resolve) => {
        mail.sendPasswordResetEmail = (name, email, url) => {
            resolve({ email, url });
            return new Promise((done) => (finishSending = done));
        };
    });

    const existing = await request('User@example.com');
    assert.deepEqual(existing, await request('nobody@example.com'));
    assert.equal(existing.status, 200);

    const { email, url } = await sent;
    assert.equal(email, user.email);
    assert.match(url, /\/password-reset\?token=[0-9a-f]{64}$/);
    assert.ok(user.resetPasswordToken && user.resetPasswordExpires > Date.now());
    finishSending();
});

test('a mail error is not shown, and cancels only the link that was not sent', async (t) => {
    const user = { _id: '2', email: 'broken@example.com', username: 'broken', save: async () => {} };
    const request = await start(t, user);
    mail.sendPasswordResetEmail = async () => {
        throw new Error('SMTP unavailable');
    };
    const canceled = new Promise((resolve) => {
        t.mock.method(User, 'updateOne', async (...args) => resolve(args));
    });

    assert.deepEqual(await request(user.email), await request('nobody2@example.com'));

    const [query, update] = await canceled;
    assert.deepEqual(query, { _id: '2', resetPasswordToken: user.resetPasswordToken });
    assert.deepEqual(Object.keys(update.$unset), ['resetPasswordToken', 'resetPasswordExpires']);
});
