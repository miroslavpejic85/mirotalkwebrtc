'use strict';

const mongoose = require('mongoose');
const { BOOKING_THEMES, DEFAULT_BOOKING_THEME } = require('../common/bookingThemes');
const { questionSchema } = require('../common/questions');

const eventSchema = new mongoose.Schema(
    {
        userId: { type: String, required: true, index: true },
        roomId: { type: mongoose.Schema.Types.ObjectId, ref: 'Room', required: true, index: true },
        slug: { type: String, required: true, lowercase: true, trim: true, unique: true, index: true },
        title: { type: String, required: true, trim: true, maxlength: 120 },
        description: { type: String, trim: true, maxlength: 4000, default: '' },
        imageUrl: { type: String, trim: true, maxlength: 2048, default: '' },
        startAt: { type: Date, required: true, index: true },
        timezone: { type: String, required: true, default: 'UTC' },
        duration: { type: Number, required: true, min: 5, max: 1440, default: 60 },
        roomType: { type: String, enum: ['P2P', 'SFU', 'C2C', 'BRO', 'CME', 'LK'], default: 'SFU' },
        theme: { type: String, enum: BOOKING_THEMES, default: DEFAULT_BOOKING_THEME },
        published: { type: Boolean, default: true },
        // With registration on, the join link is only emailed to registered people.
        registrationEnabled: { type: Boolean, default: false },
        capacity: { type: Number, min: 1, default: null }, // null: no limit set by the host
        registeredCount: { type: Number, min: 0, default: 0 },
        questions: [questionSchema],
        reminders: [
            new mongoose.Schema(
                {
                    offsetMinutes: { type: Number, required: true },
                    scheduledFor: { type: Date, required: true },
                    status: { type: String, enum: ['pending', 'queued', 'skipped'], default: 'pending' },
                },
                { _id: false }
            ),
        ],
    },
    { timestamps: true }
);

eventSchema.index({ userId: 1, startAt: 1 });
eventSchema.index({ 'reminders.status': 1, 'reminders.scheduledFor': 1 });

module.exports = mongoose.model('Event', eventSchema);
