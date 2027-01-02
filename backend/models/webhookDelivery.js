'use strict';

const mongoose = require('mongoose');

// Queue of webhook requests still to be delivered. Documents are deleted once delivered or given up,
// so the guest details inside are not kept.
const webhookDeliverySchema = new mongoose.Schema(
    {
        webhookId: { type: mongoose.Schema.Types.ObjectId, required: true, ref: 'Webhook', index: true },
        event: { type: String, required: true },
        body: { type: String, required: true },
        attempts: { type: Number, default: 0 },
        nextAttemptAt: { type: Date, default: Date.now, index: true },
    },
    { timestamps: true }
);

module.exports = mongoose.model('WebhookDelivery', webhookDeliverySchema);
