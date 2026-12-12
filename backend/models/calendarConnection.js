'use strict';

const mongoose = require('mongoose');

// OAuth link between a host and an external calendar (Google / Microsoft 365).
// Tokens are stored encrypted (AES-256-GCM) and never returned by default queries.
const calendarConnectionSchema = new mongoose.Schema(
    {
        userId: { type: String, required: true, index: true },
        provider: { type: String, enum: ['google', 'microsoft'], required: true },
        accountEmail: { type: String, default: '', trim: true, maxlength: 254 },
        refreshToken: { type: String, required: true, select: false },
        accessToken: { type: String, default: '', select: false },
        accessTokenExpiresAt: { type: Date },
        checkConflicts: { type: Boolean, default: true },
        addBookings: { type: Boolean, default: true },
        status: { type: String, enum: ['active', 'error'], default: 'active' },
        lastError: { type: String, default: '', maxlength: 300 },
        lastSyncedAt: { type: Date },
    },
    { timestamps: true }
);

calendarConnectionSchema.index({ userId: 1, provider: 1 }, { unique: true });

module.exports = mongoose.model('CalendarConnection', calendarConnectionSchema);
