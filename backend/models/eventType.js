'use strict';

const mongoose = require('mongoose');

// A bookable meeting type of a host (e.g. "15-min intro", "60-min demo"). The host profile keeps the shared
// settings (public link, timezone, weekly hours); each type has its own link, length and booking rules.
const eventTypeSchema = new mongoose.Schema(
    {
        profileId: { type: mongoose.Schema.Types.ObjectId, required: true, ref: 'BookingProfile', index: true },
        userId: { type: String, required: true, index: true },
        slug: { type: String, required: true, lowercase: true, trim: true },
        title: { type: String, required: true, trim: true, maxlength: 120 },
        description: { type: String, default: '', trim: true, maxlength: 1000 },
        enabled: { type: Boolean, default: true },
        position: { type: Number, default: 0 },
        roomType: { type: String, enum: ['P2P', 'SFU', 'C2C', 'BRO', 'CME', 'LK'], default: 'P2P' },
        durationMinutes: { type: Number, min: 5, max: 480, default: 30 },
        bufferBeforeMinutes: { type: Number, min: 0, max: 240, default: 0 },
        bufferAfterMinutes: { type: Number, min: 0, max: 240, default: 0 },
        minimumNoticeMinutes: { type: Number, min: 0, max: 43200, default: 240 },
        bookingWindowDays: { type: Number, min: 1, max: 365, default: 60 },
    },
    { timestamps: true }
);

eventTypeSchema.index({ profileId: 1, slug: 1 }, { unique: true });

module.exports = mongoose.model('EventType', eventTypeSchema);
