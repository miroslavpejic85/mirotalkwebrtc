'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { setTimeout: sleep } = require('node:timers/promises');
const { createShutdown } = require('../backend/lib/shutdown');

test('shutdown waits for requests and background jobs before closing the database', async () => {
    const steps = [];
    const finish = (name, ms) => sleep(ms).then(() => steps.push(name));
    const shutdown = createShutdown({
        getServer: () => ({ close: (done) => finish('requests', 20).then(done) }),
        jobs: [{ stop: () => finish('emails', 40) }],
        closeDatabase: async () => steps.push('database'),
        exit: (code) => steps.push(code),
    });

    await shutdown('SIGTERM');

    assert.deepEqual(steps, ['requests', 'emails', 'database', 0]);
});

test('shutdown before the server is listening still closes the database', async () => {
    const steps = [];
    const shutdown = createShutdown({
        getServer: () => null,
        jobs: [],
        closeDatabase: async () => steps.push('database'),
        exit: (code) => steps.push(code),
    });

    await shutdown('SIGTERM');

    assert.deepEqual(steps, ['database', 0]);
});

test('shutdown exits at the timeout, or at once on a second signal, when a job hangs', async () => {
    const codes = [];
    const shutdown = createShutdown({
        getServer: () => null,
        jobs: [{ stop: () => new Promise(() => {}) }],
        closeDatabase: async () => {},
        exit: (code) => codes.push(code),
        timeoutMs: 30,
    });

    shutdown('SIGTERM');
    shutdown('SIGINT');
    assert.deepEqual(codes, [1]);

    await sleep(60);
    assert.deepEqual(codes, [1, 1]);
});
