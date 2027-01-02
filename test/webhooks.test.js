'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

process.env.JWT_KEY = process.env.JWT_KEY || 'webhooks-test';
delete process.env.WEBHOOK_ALLOW_PRIVATE_NETWORK;

const Webhook = require('../backend/models/webhook');
const WebhookDelivery = require('../backend/models/webhookDelivery');
const { isPublicAddress, postJson } = require('../backend/lib/webhookRequest');
const { bookingData, createSecret, emit, readSecret, signBody, tick } = require('../backend/lib/webhooks');
const { webhookInput } = require('../backend/controllers/webhooks');

const query = (value) => {
    const promise = Promise.resolve(value);
    promise.select = promise.lean = () => promise;
    return promise;
};

function allowPrivateNetwork(t) {
    process.env.WEBHOOK_ALLOW_PRIVATE_NETWORK = 'true';
    t.after(() => delete process.env.WEBHOOK_ALLOW_PRIVATE_NETWORK);
}

// A receiver on this computer that answers with the given statuses, one per request.
async function startReceiver(t, statuses) {
    const requests = [];
    const server = http.createServer((req, res) => {
        let body = '';
        req.on('data', (chunk) => (body += chunk));
        req.on('end', () => {
            requests.push({ headers: req.headers, body });
            const status = statuses.shift();
            if (!status) return; // never answers
            res.writeHead(status, status === 302 ? { Location: '/other' } : {}).end();
        });
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    t.after(() => {
        server.closeAllConnections();
        server.close();
    });
    return { requests, url: `http://127.0.0.1:${server.address().port}/hook` };
}

// In-memory webhook and queue, with the operations used by the worker.
function setup(t, webhook) {
    const state = {
        webhook: {
            _id: 'a'.repeat(24),
            enabled: true,
            secret: createSecret(),
            lastError: '',
            deliveryHistory: [],
            ...webhook,
        },
        queue: [],
    };
    t.mock.method(Webhook, 'find', (filter) => query(filter.userId === 'host_1' ? [state.webhook] : []));
    t.mock.method(Webhook, 'findById', () => query(state.webhook));
    t.mock.method(Webhook, 'updateOne', async (_filter, update) => {
        Object.assign(state.webhook, update.$set);
        const push = update.$push?.deliveryHistory;
        if (!push) return;
        const history = [...state.webhook.deliveryHistory, ...(push.$each || [])];
        state.webhook.deliveryHistory = history.slice(push.$slice || history.length);
    });
    t.mock.method(WebhookDelivery, 'insertMany', async (items) =>
        state.queue.push(...items.map((item) => ({ attempts: 0, nextAttemptAt: new Date(0), ...item })))
    );
    t.mock.method(WebhookDelivery, 'findOneAndUpdate', (filter, update) => {
        const item = state.queue.find(({ nextAttemptAt }) => nextAttemptAt <= filter.nextAttemptAt.$lte);
        if (item) Object.assign(item, update.$set, { attempts: item.attempts + 1 });
        return query(item ? { ...item } : null);
    });
    const find = (filter) => state.queue.findIndex(({ _id }) => _id === filter._id);
    t.mock.method(WebhookDelivery, 'updateOne', async (filter, update) =>
        Object.assign(state.queue[find(filter)], update.$set)
    );
    t.mock.method(WebhookDelivery, 'deleteOne', async (filter) => state.queue.splice(find(filter), 1));
    return state;
}

const booking = {
    _id: 'booking_1',
    status: 'confirmed',
    guestName: 'Ada',
    guestEmail: 'ada@example.com',
    cancelTokenHash: 'private',
    manageToken: 'private',
    answers: [{ label: 'Company', value: 'Acme' }],
};

test('private, local and reserved addresses are not public', () => {
    for (const address of ['8.8.8.8', '172.32.0.1', '2606:4700:4700::1111']) {
        assert.equal(isPublicAddress(address), true, address);
    }
    for (const address of [
        '127.0.0.1',
        '10.0.0.5',
        '172.17.0.1',
        '192.168.1.1',
        '169.254.169.254',
        '100.64.0.1',
        '0.0.0.0',
        '::1',
        'fe80::1',
        'fd00::1',
        '::ffff:127.0.0.1',
        '64:ff9b::7f00:1',
        '2002:7f00:1::',
        'localhost',
    ]) {
        assert.equal(isPublicAddress(address), false, address);
    }
});

test('a webhook cannot reach the private network, by address or by name', async (t) => {
    const { requests, url } = await startReceiver(t, [200, 200, 200]);
    const { port } = new URL(url);
    for (const host of ['127.0.0.1', '2130706433', '[::ffff:127.0.0.1]', 'localhost']) {
        await assert.rejects(postJson(`http://${host}:${port}/`, '{}', {}), {
            message: 'This address is not on the public internet',
        });
    }
    assert.equal(requests.length, 0);
});

test('a booking is delivered once, signed, without private fields', async (t) => {
    allowPrivateNetwork(t);
    const { requests, url } = await startReceiver(t, [204]);
    const state = setup(t, { url });

    await emit('host_1', 'booking.created', bookingData(booking, { joinUrl: 'https://sfu.example.com/room' }));
    await emit('host_2', 'booking.created', bookingData(booking));
    await tick();
    await tick();

    assert.equal(requests.length, 1);
    assert.equal(state.queue.length, 0);
    const [{ headers, body }] = requests;
    const payload = JSON.parse(body);
    assert.equal(payload.event, 'booking.created');
    assert.equal(payload.id, headers['x-mirotalk-delivery']);
    assert.deepEqual(payload.data.booking.answers, [{ question: 'Company', answer: 'Acme' }]);
    assert.doesNotMatch(body, /private/);
    assert.deepEqual(state.webhook.deliveryHistory, [
        { attemptedAt: state.webhook.lastAttemptAt, event: 'booking.created', error: '' },
    ]);

    const [, timestamp, signature] = headers['x-mirotalk-signature'].match(/^t=(\d+),v1=([a-f0-9]{64})$/);
    assert.equal(signature, signBody(readSecret(state.webhook), timestamp, body));
    assert.equal(state.webhook.lastError, '');
});

test('a failed request is retried with the same id, later each time, then given up', async (t) => {
    allowPrivateNetwork(t);
    const { requests, url } = await startReceiver(t, [500, 302, 500, 500, 500, 500]);
    const state = setup(t, { url });
    await emit('host_1', 'booking.created', bookingData(booking));

    const delays = [];
    for (let attempt = 1; attempt <= 6; attempt++) {
        await tick();
        assert.equal(requests.length, attempt);
        if (!state.queue.length) break;
        delays.push(Math.round((state.queue[0].nextAttemptAt - Date.now()) / 60000));
        state.queue[0].nextAttemptAt = new Date(0);
        if (attempt === 2) assert.equal(state.webhook.lastError, 'The server answered with status 302');
    }

    assert.deepEqual(delays, [1, 5, 30, 120, 360]);
    assert.equal(state.queue.length, 0);
    assert.equal(new Set(requests.map(({ body }) => body)).size, 1);
    assert.equal(state.webhook.deliveryHistory.length, 6);
    assert.equal(state.webhook.deliveryHistory.at(-1).error, 'The server answered with status 500');
});

test('requests waiting for a paused webhook are dropped', async (t) => {
    const state = setup(t, { url: 'https://hooks.example.com' });
    await emit('host_1', 'booking.created', bookingData(booking));
    state.webhook.enabled = false;
    await tick();
    assert.equal(state.queue.length, 0);
    assert.equal(state.webhook.lastAttemptAt, undefined);
});

test('a receiver that never answers does not hold the queue', async (t) => {
    allowPrivateNetwork(t);
    const { url } = await startReceiver(t, []);
    await assert.rejects(postJson(url, '{}', {}, { timeoutMs: 50 }), { message: 'The server did not answer in time' });
});

test('a booking never fails because of the webhook queue', async (t) => {
    t.mock.method(Webhook, 'find', () => {
        throw new Error('database unavailable');
    });
    await emit('host_1', 'booking.created', bookingData(booking));
});

test('webhook settings are validated', (t) => {
    const events = ['booking.created'];
    assert.deepEqual(webhookInput({ url: ' https://a.co/x ', events: [...events, 'other'] }, { creating: true }), {
        update: { url: 'https://a.co/x', events },
    });
    assert.deepEqual(webhookInput({ enabled: false }), { update: { enabled: false } });
    for (const url of [undefined, { $ne: '' }, 'hooks', 'http://a.co', 'ftp://a.co', 'https://user:pass@a.co']) {
        assert.match(webhookInput({ url, events }, { creating: true }).error, /^Enter a valid https/, String(url));
    }
    for (const invalid of [undefined, [], ['other'], 'booking.created']) {
        assert.equal(
            webhookInput({ url: 'https://a.co', events: invalid }, { creating: true }).error,
            'Choose at least one event'
        );
    }
    allowPrivateNetwork(t);
    assert.equal(webhookInput({ url: 'http://n8n:5678/webhook' }).error, undefined);
});
