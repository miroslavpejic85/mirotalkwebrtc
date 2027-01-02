'use strict';

const mongoose = require('mongoose');
const { answerSchema } = require('../common/questions');

const bookingSchema = new mongoose.Schema(
    {
        profileId: { type: mongoose.Schema.Types.ObjectId, required: true, ref: 'BookingProfile', index: true },
        eventTypeId: { type: mongoose.Schema.Types.ObjectId, ref: 'EventType', index: true },
        // Title at booking time, so the host still sees it after the meeting type is renamed or deleted.
        eventTypeTitle: { type: String, default: '', maxlength: 120 },
        userId: { type: String, required: true, index: true },
        roomId: { type: mongoose.Schema.Types.ObjectId, ref: 'Room', index: true },
        guestName: { type: String, required: true, trim: true, maxlength: 100 },
        guestEmail: { type: String, required: true, lowercase: true, trim: true, maxlength: 254 },
        guestNotes: { type: String, default: '', trim: true, maxlength: 2000 },
        answers: [answerSchema],
        startAt: { type: Date, required: true, index: true },
        endAt: { type: Date, required: true },
        occupiedStartAt: { type: Date, required: true },
        occupiedEndAt: { type: Date, required: true },
        occupiedStarts: [{ type: Date, required: true }],
        timezone: { type: String, required: true },
        status: { type: String, enum: ['confirmed', 'canceled'], default: 'confirmed', index: true },
        cancelTokenHash: { type: String, required: true, unique: true, select: false },
        // Encrypted copy of the guest's manage link token, so reminders can include "Reschedule or cancel".
        manageToken: { type: String, select: false },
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
        canceledAt: { type: Date },
        rescheduledAt: { type: Date },
        rescheduleCount: { type: Number, default: 0 },
        externalEvents: [
            new mongoose.Schema(
                {
                    provider: { type: String, enum: ['google', 'microsoft'], required: true },
                    connectionId: { type: mongoose.Schema.Types.ObjectId, required: true },
                    eventId: { type: String, required: true },
                },
                { _id: false }
            ),
        ],
    },
    { timestamps: true }
);

bookingSchema.index({ status: 1, 'reminders.status': 1, 'reminders.scheduledFor': 1 });

bookingSchema.index(
    { profileId: 1, occupiedStarts: 1 },
    { unique: true, partialFilterExpression: { status: 'confirmed' } }
);

module.exports = mongoose.model('Booking', bookingSchema);
