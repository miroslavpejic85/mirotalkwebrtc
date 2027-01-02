'use strict';

const crypto = require('crypto');
const EmailInvitation = require('../models/emailInvitation');
const Event = require('../models/event');
const EventRegistration = require('../models/eventRegistration');
const Room = require('../models/room');
const User = require('../models/users');
const emailQueue = require('./emailQueue');
const webhooks = require('./webhooks');
const { formatWhen } = require('./bookingReminders');
const { buildRoomUrl } = require('./calendarLifecycle');
const { DAILY_CAP, EVENT_SOURCE, exceedsDailyCap } = require('./invitationLimits');
const config = require('../config');

const TOKEN_PATTERN = /^([a-f0-9]{24})([a-f0-9]{64})$/;

function signRegistration(id) {
    return crypto.createHmac('sha256', process.env.JWT_KEY).update(`mirotalkwebrtc:event-registration:${id}`).digest();
}

// The link that manages a registration is signed, so nothing secret has to be stored.
function registrationToken(registration) {
    const id = String(registration._id);
    return `${id}${signRegistration(id).toString('hex')}`;
}

async function findRegistrationByToken(token) {
    const [, id, signature] = TOKEN_PATTERN.exec(String(token)) || [];
    if (!id || !crypto.timingSafeEqual(Buffer.from(signature, 'hex'), signRegistration(id))) return null;
    return EventRegistration.findById(id).lean();
}

function manageUrl(registration) {
    const serverUrl = String(process.env.SERVER_URL || config?.OG?.url || '').replace(/\/$/, '');
    return `${serverUrl}/event/registration/${registrationToken(registration)}`;
}

function hasEventEnded(event, now = Date.now()) {
    return new Date(event.startAt).getTime() + event.duration * 60000 <= now;
}

// Every attendee gets emails, so an event without a limit still stops at the daily email cap of the host.
function seatLimit(event) {
    return Math.min(event.capacity || DAILY_CAP, DAILY_CAP);
}

function isEventFull(event) {
    return (event.registeredCount || 0) >= seatLimit(event);
}

function eventEmailJob(event, room, host, recipient, fields) {
    return {
        source: EVENT_SOURCE,
        userId: event.userId,
        roomId: String(room._id),
        roomType: room.type,
        room: room.room,
        roomUrl: buildRoomUrl(room),
        title: event.title,
        date: room.date,
        time: room.time,
        timezone: room.timezone,
        startAt: room.startAt,
        duration: room.duration || undefined,
        calendarUid: room.calendarUid,
        calendarSequence: room.calendarSequence,
        inviterName: host?.username,
        recipient,
        ...fields,
    };
}

function findHost(event) {
    return User.findById(event.userId).select('username').lean();
}

async function sendConfirmation(event, room, registration) {
    const job = eventEmailJob(event, room, await findHost(event), registration.email, {
        kind: 'invitation',
        subject: `You are registered: ${event.title} - ${formatWhen(event.startAt, event.timezone)}`,
        message: `Can't make it? Cancel your registration: ${manageUrl(registration)}`,
        attendeeStatus: 'accepted',
        attendeeRespondedAt: new Date(),
    });
    return emailQueue.enqueue([job]);
}

function releaseSeat(eventId) {
    return Event.updateOne({ _id: eventId, registeredCount: { $gt: 0 } }, { $inc: { registeredCount: -1 } });
}

// Creates the registration, or confirms a canceled one again. Returns null when the person is already registered.
async function confirmRegistration(event, existing, { name, email, answers }) {
    if (existing) {
        return EventRegistration.findOneAndUpdate(
            { _id: existing._id, status: 'canceled' },
            { $set: { name, answers, status: 'confirmed', registeredAt: new Date() }, $unset: { canceledAt: 1 } },
            { returnDocument: 'after' }
        );
    }
    try {
        return await EventRegistration.create({ eventId: event._id, userId: event.userId, name, email, answers });
    } catch (error) {
        if (error.code === 11000) return null;
        throw error;
    }
}

// Returns { error, status } or {}. Someone already registered gets the same answer and the email again,
// so the page never tells who is registered.
async function registerAttendee(event, { name, email, answers = [] }) {
    if (hasEventEnded(event)) return { status: 409, error: 'This event has already ended' };
    let room = await Room.findById(event.roomId).lean();
    if (!room) return { status: 404, error: 'Event room not found' };
    if ((await exceedsDailyCap(event.userId, 1, { source: EVENT_SOURCE, kind: 'invitation' })).exceeded) {
        return { status: 429, error: 'The host cannot accept more registrations today' };
    }

    const existing = await EventRegistration.findOne({ eventId: event._id, email }).lean();
    if (existing?.status === 'confirmed') {
        await sendConfirmation(event, room, existing);
        return {};
    }

    // Takes the seat in one step, so two people cannot both get the last one.
    const reserved = await Event.updateOne(
        { _id: event._id, registrationEnabled: true, registeredCount: { $not: { $gte: seatLimit(event) } } },
        { $inc: { registeredCount: 1 } }
    );
    if (!reserved.modifiedCount) return { status: 409, error: 'This event is full' };

    let registration;
    try {
        registration = await confirmRegistration(event, existing, { name, email, answers });
        if (!registration) {
            await releaseSeat(event._id);
            return {};
        }
        if (existing) {
            // The calendar of this person already has a cancellation: only a higher sequence brings the event back.
            room = await Room.findByIdAndUpdate(
                room._id,
                { $inc: { calendarSequence: 1 } },
                { returnDocument: 'after' }
            ).lean();
        }
        await sendConfirmation(event, room, registration);
        await webhooks.emit(
            event.userId,
            'registration.created',
            webhooks.registrationData(event, registration, { joinUrl: buildRoomUrl(room) })
        );
        return {};
    } catch (error) {
        await releaseSeat(event._id);
        if (registration) {
            await EventRegistration.updateOne({ _id: registration._id }, { $set: { status: 'canceled' } });
        }
        throw error;
    }
}

// Cancels one registration, frees its seat and removes the event from the calendar of that person only.
async function cancelRegistration(registrationId, canceledBy) {
    const registration = await EventRegistration.findOneAndUpdate(
        { _id: registrationId, status: 'confirmed' },
        { $set: { status: 'canceled', canceledAt: new Date() } },
        { returnDocument: 'after' }
    ).lean();
    if (!registration) return null;
    await releaseSeat(registration.eventId);

    const event = await Event.findById(registration.eventId).lean();
    if (!event) return registration;
    await webhooks.emit(
        event.userId,
        'registration.canceled',
        webhooks.registrationData(event, registration, { canceledBy })
    );
    if (hasEventEnded(event)) return registration;
    const room = await Room.findByIdAndUpdate(
        event.roomId,
        { $inc: { calendarSequence: 1 }, $pull: { calendarRecipients: registration.email } },
        { returnDocument: 'after' }
    ).lean();
    if (!room) return registration;
    await EmailInvitation.updateMany(
        { roomId: String(room._id), recipient: registration.email, status: 'pending' },
        { $set: { status: 'superseded', lastError: 'Registration canceled' } }
    );
    await emailQueue.enqueue([
        eventEmailJob(event, room, await findHost(event), registration.email, {
            kind: 'cancellation',
            subject: `Registration canceled: ${event.title}`,
        }),
    ]);
    return registration;
}

module.exports = {
    cancelRegistration,
    eventEmailJob,
    findHost,
    findRegistrationByToken,
    hasEventEnded,
    isEventFull,
    manageUrl,
    registerAttendee,
    registrationToken,
    seatLimit,
};
