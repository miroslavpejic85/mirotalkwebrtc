'use strict';

const Event = require('../models/event');
const EventRegistration = require('../models/eventRegistration');
const Room = require('../models/room');
const User = require('../models/users');
const emailUtils = require('../common/emailUtils');
const { collectAnswers } = require('../common/questions');
const { BOOKING_THEMES, DEFAULT_BOOKING_THEME } = require('../common/bookingThemes');
const { isOwnerEntitled } = require('../middleware/saas');
const { cancelRegistration, findRegistrationByToken, registerAttendee } = require('../lib/eventRegistrations');
const { authUser, eventPayload } = require('./events');
const logs = require('../common/logs');

const log = new logs('Controllers-event-registrations');

async function registerForEvent(req, res) {
    try {
        const event = await Event.findOne({ slug: req.params.slug, published: true }).lean();
        if (!event || !(await isOwnerEntitled(event.userId))) {
            return res.status(404).json({ message: 'Event not found' });
        }
        if (!event.registrationEnabled) {
            return res.status(409).json({ message: 'Registration is not open for this event' });
        }
        const email = emailUtils.normalizeEmail(req.body?.email);
        const name = String(req.body?.name || '')
            .trim()
            .slice(0, 100);
        if (!name || emailUtils.validateEmailList([email], { max: 1 }).valid.length !== 1) {
            return res.status(400).json({ message: 'Name and a valid email are required' });
        }
        const { answers, error } = collectAnswers(event.questions, req.body.answers);
        if (error) return res.status(400).json({ message: error });
        const result = await registerAttendee(event, { name, email, answers });
        if (result.error) return res.status(result.status).json({ message: result.error });
        // The join link is only sent by email: the address is checked that way.
        return res.status(201).json({ message: 'Registration received' });
    } catch (error) {
        log.error('Event registration error', error);
        return res.status(400).json({ message: error.message });
    }
}

async function getRegistration(req, res) {
    try {
        const registration = await findRegistrationByToken(req.params.token);
        const event = registration && (await Event.findById(registration.eventId).lean());
        if (!event) return res.status(404).json({ message: 'Registration not found' });
        const confirmed = registration.status === 'confirmed';
        const [room, organizer] = await Promise.all([
            confirmed ? Room.findById(event.roomId).lean() : null,
            User.findById(event.userId).select('username').lean(),
        ]);
        return res.json({ status: registration.status, event: eventPayload(event, room, organizer) });
    } catch (error) {
        log.error('Event registration lookup error', error);
        return res.status(400).json({ message: error.message });
    }
}

async function cancelOwnRegistration(req, res) {
    try {
        const registration = await findRegistrationByToken(req.params.token);
        if (!registration) return res.status(404).json({ message: 'Registration not found' });
        await cancelRegistration(registration._id, 'guest');
        return res.json({ message: 'Registration canceled' });
    } catch (error) {
        log.error('Event registration cancel error', error);
        return res.status(400).json({ message: error.message });
    }
}

async function findOwnEvent(req) {
    const owner = await authUser(req);
    return owner && Event.findOne({ _id: req.params.id, userId: String(owner._id) }).lean();
}

async function listAttendees(req, res) {
    try {
        const event = await findOwnEvent(req);
        if (!event) return res.status(404).json({ message: 'Event not found' });
        const registrations = await EventRegistration.find({ eventId: event._id, status: 'confirmed' })
            .sort({ registeredAt: 1 })
            .lean();
        return res.json(
            registrations.map(({ _id, name, email, registeredAt, answers = [] }) => ({
                id: String(_id),
                name,
                email,
                registeredAt,
                answers,
            }))
        );
    } catch (error) {
        log.error('Event attendees error', error);
        return res.status(400).json({ message: error.message });
    }
}

async function removeAttendee(req, res) {
    try {
        const event = await findOwnEvent(req);
        const registration =
            event && (await EventRegistration.findOne({ _id: req.params.registrationId, eventId: event._id }).lean());
        if (!registration) return res.status(404).json({ message: 'Registration not found' });
        await cancelRegistration(registration._id, 'host');
        return res.json({ message: 'Registration canceled' });
    } catch (error) {
        log.error('Event attendee removal error', error);
        return res.status(400).json({ message: error.message });
    }
}

// Like getEventPageTheme, for the page opened from the link in the registration email.
async function getRegistrationPageTheme(token) {
    try {
        const registration = await findRegistrationByToken(token);
        const event = registration && (await Event.findById(registration.eventId).select('theme').lean());
        return BOOKING_THEMES.includes(event?.theme) ? event.theme : DEFAULT_BOOKING_THEME;
    } catch (error) {
        log.warn('Event page theme lookup failed', error.message);
        return DEFAULT_BOOKING_THEME;
    }
}

module.exports = {
    cancelOwnRegistration,
    getRegistration,
    getRegistrationPageTheme,
    listAttendees,
    registerForEvent,
    removeAttendee,
};
