'use strict';

const mongoose = require('mongoose');
const { WEBHOOK_EVENTS } = require('../common/webhookEvents');

// An address of the host that receives bookings and event registrations.
const webhookSchema = new mongoose.Schema(
    {
        userId: { type: String, required: true, index: true },
        url: { type: String, required: true, maxlength: 2048 },
        events: [{ type: String, enum: WEBHOOK_EVENTS }],
        enabled: { type: Boolean, default: true },
        secret: { type: String, required: true, select: false }, // encrypted
        lastAttemptAt: { type: Date },
        lastError: { type: String, default: '', maxlength: 300 }, // empty: the last attempt was delivered
        deliveryHistory: [
            {
                attemptedAt: { type: Date, required: true },
                event: { type: String, enum: [...WEBHOOK_EVENTS, 'test'], required: true },
                error: { type: String, default: '', maxlength: 300 }, // empty: delivered
            },
        ],
    },
    { timestamps: true }
);

module.exports = mongoose.model('Webhook', webhookSchema);
