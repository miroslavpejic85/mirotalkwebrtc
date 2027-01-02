'use strict';

// Sends the bookings and event registrations of a host to the addresses the host added (see https://docs.mirotalk.com/mirotalk-web/webhooks/).
// Requests wait in MongoDB and are retried, so a receiver that is down for some hours misses nothing.

const crypto = require('crypto');
const { setTimeout: sleep } = require('timers/promises');
const mongoose = require('mongoose');
const Webhook = require('../models/webhook');
const WebhookDelivery = require('../models/webhookDelivery');
const { postJson } = require('./webhookRequest');
const { encryptPayload, decryptPayload } = require('../common/tokenPayload');
const logs = require('../common/logs');

const log = new logs('Webhooks');

const SECRET_CONTEXT = 'mirotalkwebrtc:webhook-secret';
const POLL_MS = 5000;
const CONCURRENCY = 5;
const MINUTE = 60000;
// Wait after each failed attempt; after the last one the request is given up.
const RETRY_DELAYS_MS = [1, 5, 30, 120, 360].map((minutes) => minutes * MINUTE);
// A claimed request is free again after this time, in case the server stops while sending it.
const CLAIM_MS = MINUTE;

let timer = null;
let running = false;
let stopped = false;

function createSecret() {
    const secret = `whsec_${crypto.randomBytes(24).toString('hex')}`;
    return encryptPayload(secret, process.env.JWT_KEY, SECRET_CONTEXT);
}

function readSecret(webhook) {
    try {
        return decryptPayload(webhook.secret, process.env.JWT_KEY, SECRET_CONTEXT);
    } catch (_) {
        throw new Error('The signing secret cannot be read. Delete this webhook and add it again.');
    }
}

function signBody(secret, timestamp, body) {
    return crypto.createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex');
}

function answersData(answers) {
    return (answers || []).map(({ label, value }) => ({ question: label, answer: value }));
}

function bookingData(booking, extra = {}) {
    return {
        booking: {
            id: String(booking._id),
            status: booking.status,
            title: booking.eventTypeTitle || '',
            startAt: booking.startAt,
            endAt: booking.endAt,
            timezone: booking.timezone,
            guest: { name: booking.guestName, email: booking.guestEmail },
            notes: booking.guestNotes || '',
            answers: answersData(booking.answers),
            ...extra,
        },
    };
}

function registrationData(event, registration, extra = {}) {
    return {
        registration: {
            id: String(registration._id),
            status: registration.status,
            guest: { name: registration.name, email: registration.email },
            registeredAt: registration.registeredAt,
            answers: answersData(registration.answers),
            event: {
                id: String(event._id),
                title: event.title,
                startAt: event.startAt,
                timezone: event.timezone,
                durationMinutes: event.duration,
            },
            ...extra,
        },
    };
}

function buildRequest(webhookId, event, data) {
    const _id = new mongoose.Types.ObjectId();
    const body = JSON.stringify({ id: String(_id), event, createdAt: new Date(), data });
    return { _id, webhookId, event, body };
}

// Never throws: a booking must not fail because of a webhook.
async function emit(userId, event, data) {
    try {
        const webhooks = await Webhook.find({ userId: String(userId), enabled: true, events: event })
            .select('_id')
            .lean();
        if (!webhooks.length) return;
        await WebhookDelivery.insertMany(webhooks.map((webhook) => buildRequest(webhook._id, event, data)));
        if (timer) setImmediate(tick);
    } catch (error) {
        log.error('Webhook queue error', { event, error: error.message });
    }
}

// Throws an error whose message can be shown to the host.
async function send(webhook, { _id, event, body }) {
    const timestamp = Math.floor(Date.now() / 1000);
    const status = await postJson(webhook.url, body, {
        'X-MiroTalk-Event': event,
        'X-MiroTalk-Delivery': String(_id),
        'X-MiroTalk-Signature': `t=${timestamp},v1=${signBody(readSecret(webhook), timestamp, body)}`,
    });
    if (status < 200 || status > 299) throw new Error(`The server answered with status ${status}`);
}

// Sends and saves the outcome on the webhook, for its host. Returns the error message, or ''.
async function attempt(webhook, delivery) {
    const attemptedAt = new Date();
    let lastError = '';
    try {
        await send(webhook, delivery);
    } catch (error) {
        lastError = error.message;
    }
    await Webhook.updateOne(
        { _id: webhook._id },
        {
            $set: { lastAttemptAt: attemptedAt, lastError },
            $push: {
                deliveryHistory: {
                    $each: [{ attemptedAt, event: delivery.event, error: lastError }],
                    $slice: -10,
                },
            },
        }
    );
    return lastError;
}

function sendTest(webhook) {
    const startAt = new Date(Date.now() + 24 * 60 * MINUTE);
    const booking = {
        _id: new mongoose.Types.ObjectId(),
        status: 'confirmed',
        eventTypeTitle: 'Test meeting',
        startAt,
        endAt: new Date(startAt.getTime() + 30 * MINUTE),
        timezone: 'UTC',
        guestName: 'Test Guest',
        guestEmail: 'guest@example.com',
        guestNotes: 'This is a test.',
        answers: [{ label: 'Company', value: 'Example Ltd' }],
    };
    return attempt(webhook, buildRequest(webhook._id, 'test', bookingData(booking)));
}

async function processDelivery(delivery) {
    const webhook = await Webhook.findById(delivery.webhookId).select('+secret').lean();
    if (webhook?.enabled) {
        const error = await attempt(webhook, delivery);
        const delay = RETRY_DELAYS_MS[delivery.attempts - 1];
        if (error && delay) {
            await WebhookDelivery.updateOne(
                { _id: delivery._id },
                { $set: { nextAttemptAt: new Date(Date.now() + delay) } }
            );
            return;
        }
        if (error) log.warn('Webhook given up', { webhookId: String(webhook._id), event: delivery.event, error });
    }
    await WebhookDelivery.deleteOne({ _id: delivery._id });
}

// Atomic, so two servers (or ticks) never send the same request at the same time.
function claimNext() {
    return WebhookDelivery.findOneAndUpdate(
        { nextAttemptAt: { $lte: new Date() } },
        { $set: { nextAttemptAt: new Date(Date.now() + CLAIM_MS) }, $inc: { attempts: 1 } },
        { sort: { nextAttemptAt: 1 }, returnDocument: 'after' }
    ).lean();
}

async function work() {
    while (!stopped) {
        const delivery = await claimNext();
        if (!delivery) return;
        await processDelivery(delivery);
    }
}

async function tick() {
    if (running || stopped) return;
    running = true;
    try {
        await Promise.all(Array.from({ length: CONCURRENCY }, work));
    } catch (error) {
        log.error('Webhook worker error', { error: error.message });
    } finally {
        running = false;
    }
}

function start() {
    if (timer) return;
    stopped = false;
    timer = setInterval(tick, POLL_MS);
    if (timer.unref) timer.unref();
}

async function stop() {
    stopped = true;
    if (timer) clearInterval(timer);
    timer = null;
    // Let the requests being sent finish, so they are not repeated after a restart.
    while (running) await sleep(50);
}

async function removeWebhooks(filter) {
    const ids = await Webhook.find(filter).distinct('_id');
    await WebhookDelivery.deleteMany({ webhookId: { $in: ids } });
    return Webhook.deleteMany({ _id: { $in: ids } });
}

function removeUserWebhooks(userIds) {
    return removeWebhooks({ userId: { $in: userIds.map(String) } });
}

module.exports = {
    bookingData,
    createSecret,
    emit,
    readSecret,
    registrationData,
    removeUserWebhooks,
    removeWebhooks,
    sendTest,
    signBody,
    start,
    stop,
    tick,
};
