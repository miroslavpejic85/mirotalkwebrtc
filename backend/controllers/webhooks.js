'use strict';

const User = require('../models/users');
const Webhook = require('../models/webhook');
const WebhookDelivery = require('../models/webhookDelivery');
const webhooks = require('../lib/webhooks');
const { isPrivateNetworkAllowed } = require('../lib/webhookRequest');
const { WEBHOOK_EVENTS } = require('../common/webhookEvents');
const logs = require('../common/logs');

const log = new logs('Controllers-webhooks');
const MAX_WEBHOOKS = 5;

function isValidUrl(value) {
    if (typeof value !== 'string' || value.length > 2048) return false;
    try {
        const { protocol, username, password } = new URL(value);
        if (username || password) return false;
        return protocol === 'https:' || (protocol === 'http:' && isPrivateNetworkAllowed());
    } catch (_) {
        return false;
    }
}

// Validates the settings sent by the host; returns { update } or { error }.
function webhookInput(body, { creating = false } = {}) {
    const update = {};
    if (body.url !== undefined || creating) {
        const url = typeof body.url === 'string' ? body.url.trim() : body.url;
        if (!isValidUrl(url)) {
            const schemes = isPrivateNetworkAllowed() ? 'http:// or https://' : 'https://';
            return { error: `Enter a valid ${schemes} address` };
        }
        update.url = url;
    }
    if (body.events !== undefined || creating) {
        const events = Array.isArray(body.events) ? WEBHOOK_EVENTS.filter((event) => body.events.includes(event)) : [];
        if (!events.length) return { error: 'Choose at least one event' };
        update.events = events;
    }
    if (body.enabled !== undefined) {
        if (typeof body.enabled !== 'boolean') return { error: 'Invalid enabled' };
        update.enabled = body.enabled;
    }
    return { update };
}

function webhookPayload(webhook, pending = { queued: 0, attempts: 0, nextAttemptAt: null }) {
    return {
        id: String(webhook._id),
        url: webhook.url,
        events: webhook.events,
        enabled: webhook.enabled,
        lastAttemptAt: webhook.lastAttemptAt || null,
        lastError: webhook.lastError || '',
        pending: {
            queued: pending.queued || 0,
            attempts: pending.attempts || 0,
            nextAttemptAt: pending.nextAttemptAt || null,
        },
        history: (webhook.deliveryHistory || []).map((item) => ({
            attemptedAt: item.attemptedAt || null,
            event: item.event,
            error: item.error || '',
        })),
    };
}

function pendingByWebhook(deliveries = []) {
    return deliveries.reduce((summary, delivery) => {
        const key = String(delivery.webhookId);
        const nextAttemptAt = delivery.nextAttemptAt || null;
        if (!summary[key]) {
            summary[key] = { queued: 0, attempts: 0, nextAttemptAt };
        }
        summary[key].queued += 1;
        summary[key].attempts = Math.max(summary[key].attempts, delivery.attempts || 0);
        if (nextAttemptAt && (!summary[key].nextAttemptAt || nextAttemptAt < summary[key].nextAttemptAt)) {
            summary[key].nextAttemptAt = nextAttemptAt;
        }
        return summary;
    }, {});
}

// Runs the handler with the id of the signed-in user.
function forUser(handler) {
    return async (req, res) => {
        try {
            const { email, username } = req.user || {};
            const user = req.user && (await User.findOne({ email, username }).select('_id').lean());
            if (!user) return res.status(403).json({ message: 'Access denied' });
            return await handler(req, res, String(user._id));
        } catch (error) {
            log.error('Webhook settings error', error);
            return res.status(400).json({ message: error.message });
        }
    };
}

// Same, for one webhook of the user, loaded with its secret.
function forWebhook(handler) {
    return forUser(async (req, res, userId) => {
        const webhook = await Webhook.findOne({ _id: req.params.id, userId }).select('+secret').lean();
        if (!webhook) return res.status(404).json({ message: 'Webhook not found' });
        return handler(req, res, webhook);
    });
}

const listWebhooks = forUser(async (req, res, userId) => {
    const items = await Webhook.find({ userId }).sort({ createdAt: 1 }).lean();
    const ids = items.map(({ _id }) => _id);
    const pending = ids.length
        ? pendingByWebhook(
              await WebhookDelivery.find({ webhookId: { $in: ids } })
                  .select('webhookId attempts nextAttemptAt')
                  .lean()
          )
        : {};
    return res.json(items.map((item) => webhookPayload(item, pending[String(item._id)])));
});

const createWebhook = forUser(async (req, res, userId) => {
    const { update, error } = webhookInput(req.body || {}, { creating: true });
    if (error) return res.status(400).json({ message: error });
    if ((await Webhook.countDocuments({ userId })) >= MAX_WEBHOOKS) {
        return res.status(400).json({ message: `You can add up to ${MAX_WEBHOOKS} webhooks` });
    }
    const webhook = await Webhook.create({ ...update, userId, secret: webhooks.createSecret() });
    return res.status(201).json(webhookPayload(webhook));
});

const updateWebhook = forWebhook(async (req, res, { _id }) => {
    const { update, error } = webhookInput(req.body || {});
    if (error) return res.status(400).json({ message: error });
    const webhook = await Webhook.findByIdAndUpdate(_id, { $set: update }, { returnDocument: 'after' }).lean();
    return res.json(webhookPayload(webhook));
});

const deleteWebhook = forWebhook(async (req, res, { _id }) => {
    await webhooks.removeWebhooks({ _id });
    return res.json({ message: 'Webhook deleted' });
});

const getWebhookSecret = forWebhook(async (req, res, webhook) => {
    res.set('Cache-Control', 'no-store');
    return res.json({ secret: webhooks.readSecret(webhook) });
});

const testWebhook = forWebhook(async (req, res, webhook) => {
    const error = await webhooks.sendTest(webhook);
    return res.json({ delivered: !error, error });
});

module.exports = {
    createWebhook,
    deleteWebhook,
    getWebhookSecret,
    listWebhooks,
    testWebhook,
    updateWebhook,
    webhookInput,
};
