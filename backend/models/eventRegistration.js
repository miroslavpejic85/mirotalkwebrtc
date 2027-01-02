'use strict';

const mongoose = require('mongoose');
const { answerSchema } = require('../common/questions');

// A person registered for a public event. One document per event and email: registering again after
// canceling reuses it.
const eventRegistrationSchema = new mongoose.Schema(
    {
        eventId: { type: mongoose.Schema.Types.ObjectId, required: true, ref: 'Event' },
        userId: { type: String, required: true, index: true }, // host
        name: { type: String, required: true, trim: true, maxlength: 100 },
        email: { type: String, required: true, lowercase: true, trim: true, maxlength: 254 },
        answers: [answerSchema],
        status: { type: String, enum: ['confirmed', 'canceled'], default: 'confirmed' },
        registeredAt: { type: Date, default: Date.now },
        canceledAt: { type: Date },
    },
    { timestamps: true }
);

eventRegistrationSchema.index({ eventId: 1, email: 1 }, { unique: true });

module.exports = mongoose.model('EventRegistration', eventRegistrationSchema);
