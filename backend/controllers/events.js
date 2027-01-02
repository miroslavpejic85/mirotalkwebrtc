'use strict';

const crypto = require('crypto');
const BookingProfile = require('../models/bookingProfile');
const Event = require('../models/event');
const EventRegistration = require('../models/eventRegistration');
const Room = require('../models/room');
const User = require('../models/users');
const { BOOKING_THEMES, DEFAULT_BOOKING_THEME } = require('../common/bookingThemes');
const { normalizeTimezone, zonedDateTimeToUtc, getZonedParts } = require('../common/schedule');
const { roomAccessError } = require('../common/roomAccess');
const { normalizeQuestions } = require('../common/questions');
const { isOwnerEntitled } = require('../middleware/saas');
const { updateRoomAndNotify, deleteRoomAndNotify } = require('../lib/roomChanges');
const { buildEventReminders } = require('../lib/eventReminders');
const { hasEventEnded, isEventFull, seatLimit } = require('../lib/eventRegistrations');
const { formatWhen } = require('../lib/bookingReminders');
const { DAILY_CAP } = require('../lib/invitationLimits');
const config = require('../config');
const logs = require('../common/logs');

const log = new logs('Controllers-events');
const ROOM_TYPES = new Set(['P2P', 'SFU', 'C2C', 'BRO', 'CME', 'LK']);

function pad(value) {
    return String(value).padStart(2, '0');
}

function roomUrl(room) {
    const value = encodeURIComponent(room.room);
    if (room.type === 'P2P') return `${config.MiroTalk.P2P.Join}${value}`;
    if (room.type === 'SFU') return `${config.MiroTalk.SFU.Join}?room=${value}`;
    if (room.type === 'C2C') return `${config.MiroTalk.C2C.Room}${value}`;
    if (room.type === 'BRO') return `${config.MiroTalk.BRO.Viewer}${value}`;
    if (room.type === 'CME') return `${config.MiroTalk.CME.Room}${value}`;
    if (room.type === 'LK') return `${config.MiroTalk.LK.Room}${value}`;
    return '';
}

async function authUser(req) {
    if (!req.user) return null;
    return User.findOne({ email: req.user.email, username: req.user.username })
        .select('_id username email role allow')
        .lean();
}

function eventPayload(event, room, organizer) {
    return {
        id: String(event._id),
        slug: event.slug,
        title: event.title,
        description: event.description,
        imageUrl: event.imageUrl || '',
        startAt: event.startAt,
        timezone: event.timezone,
        duration: event.duration,
        roomType: event.roomType,
        theme: event.theme || DEFAULT_BOOKING_THEME,
        published: event.published,
        roomUrl: room ? roomUrl(room) : '',
        organizer: organizer?.username || '',
        createdAt: event.createdAt,
        updatedAt: event.updatedAt,
    };
}

function hostEventPayload(event, room, owner) {
    return {
        ...eventPayload(event, room, owner),
        registrationEnabled: event.registrationEnabled === true,
        capacity: event.capacity || null,
        registeredCount: event.registeredCount || 0,
        questions: event.questions || [],
    };
}

// What visitors see: with registration on, the join link is only sent by email.
function publicEventPayload(event, room, organizer) {
    const enabled = event.registrationEnabled === true;
    return {
        ...eventPayload(event, enabled ? null : room, organizer),
        registration: {
            enabled,
            full: enabled && isEventFull(event),
            questions: enabled ? event.questions || [] : [],
            seatsLeft: enabled && event.capacity ? Math.max(0, seatLimit(event) - (event.registeredCount || 0)) : null,
        },
    };
}

// Settings left out of the request keep their current value.
function registrationInput(body, current = {}) {
    const { questions, error } = body.questions === undefined ? {} : normalizeQuestions(body.questions);
    if (error) return { error };
    const seats = seatsInput(body, current);
    return seats.error || !questions ? seats : { ...seats, questions };
}

function seatsInput(body, current) {
    const registrationEnabled =
        body.registrationEnabled === undefined
            ? current.registrationEnabled === true
            : body.registrationEnabled === true;
    if (registrationEnabled && body.registrationEnabled && process.env.EMAIL_INVITATION_SERVER_SIDE !== 'true') {
        return { error: 'Registration needs server-side email invitations, which are disabled' };
    }
    if (body.capacity === undefined) return { registrationEnabled, capacity: current.capacity || null };
    if (body.capacity === null || body.capacity === '') return { registrationEnabled, capacity: null };
    const capacity = Number(body.capacity);
    if (!Number.isInteger(capacity) || capacity < 1 || capacity > DAILY_CAP) {
        return { error: `Seats must be a whole number between 1 and ${DAILY_CAP}` };
    }
    return { registrationEnabled, capacity };
}

function scheduleInput(body) {
    const timezone = normalizeTimezone(body.timezone || 'UTC');
    const startAt = timezone && zonedDateTimeToUtc(body.date, body.time, timezone);
    const duration = Number(body.duration);
    if (!timezone || !startAt) return { error: 'Select a valid event date, time, and timezone' };
    if (!Number.isInteger(duration) || duration < 5 || duration > 1440) {
        return { error: 'Duration must be between 5 and 1440 minutes' };
    }
    return { timezone, startAt, duration };
}

function textInput(body) {
    const title = String(body.title || '').trim();
    const description = String(body.description || '').trim();
    const imageUrl = String(body.imageUrl || '').trim();
    if (!title) return { error: 'Event title is required' };
    if (title.length > 120) return { error: 'Event title cannot exceed 120 characters' };
    if (description.length > 4000) return { error: 'Event description cannot exceed 4000 characters' };
    if (imageUrl.length > 2048) return { error: 'Event image URL cannot exceed 2048 characters' };
    if (imageUrl) {
        try {
            const parsed = new URL(imageUrl);
            if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('Invalid protocol');
        } catch (_) {
            return { error: 'Enter a valid HTTP or HTTPS image URL' };
        }
    }
    return { title, description, imageUrl };
}

function themeInput(body, fallback) {
    if (body.theme === undefined) return { theme: fallback };
    if (!BOOKING_THEMES.includes(body.theme)) return { error: 'Select a valid event page theme' };
    return { theme: body.theme };
}

async function hostTheme(userId) {
    const profile = await BookingProfile.findOne({ userId }).select('theme').lean();
    return profile?.theme || DEFAULT_BOOKING_THEME;
}

function localSchedule(instant, timezone) {
    const parts = getZonedParts(instant, timezone);
    return {
        date: `${parts.year}-${pad(parts.month)}-${pad(parts.day)}`,
        time: `${pad(parts.hour)}:${pad(parts.minute)}`,
    };
}

async function createEvent(req, res) {
    let room;
    try {
        const owner = await authUser(req);
        if (!owner) return res.status(403).json({ message: 'Access denied' });
        const text = textInput(req.body);
        if (text.error) return res.status(400).json({ message: text.error });
        const schedule = scheduleInput(req.body);
        if (schedule.error) return res.status(400).json({ message: schedule.error });
        const roomType = ROOM_TYPES.has(req.body.roomType) ? req.body.roomType : 'SFU';
        const accessError = roomAccessError(owner, { type: roomType });
        if (accessError) return res.status(403).json({ message: accessError });
        const appearance = themeInput(req.body, await hostTheme(String(owner._id)));
        if (appearance.error) return res.status(400).json({ message: appearance.error });
        const registration = registrationInput(req.body);
        if (registration.error) return res.status(400).json({ message: registration.error });
        const roomName = `event-${crypto.randomBytes(12).toString('hex')}`;

        room = await Room.create({
            userId: String(owner._id),
            type: roomType,
            tag: text.title,
            email: owner.email,
            date: req.body.date,
            time: req.body.time,
            timezone: schedule.timezone,
            startAt: schedule.startAt,
            duration: schedule.duration,
            room: roomName,
        });
        const event = await Event.create({
            userId: String(owner._id),
            roomId: room._id,
            slug: `${
                text.title
                    .toLowerCase()
                    .replace(/[^a-z0-9]+/g, '-')
                    .replace(/^-|-$/g, '')
                    .slice(0, 48) || 'event'
            }-${crypto.randomBytes(4).toString('hex')}`,
            title: text.title,
            description: text.description,
            imageUrl: text.imageUrl,
            startAt: schedule.startAt,
            timezone: schedule.timezone,
            duration: schedule.duration,
            roomType,
            theme: appearance.theme,
            published: req.body.published !== false,
            ...registration,
            reminders: registration.registrationEnabled ? buildEventReminders(schedule.startAt) : [],
        });
        res.status(201).json(hostEventPayload(event, room, owner));
    } catch (error) {
        if (room?._id) await Room.findByIdAndDelete(room._id).catch(() => {});
        log.error('Event create error', error);
        res.status(400).json({ message: error.message });
    }
}

async function listEvents(req, res) {
    try {
        const owner = await authUser(req);
        if (!owner) return res.status(403).json({ message: 'Access denied' });
        const events = await Event.find({ userId: String(owner._id) })
            .sort({ startAt: 1 })
            .lean();
        const rooms = await Room.find({ _id: { $in: events.map((event) => event.roomId) } }).lean();
        const roomById = new Map(rooms.map((room) => [String(room._id), room]));
        res.json(events.map((event) => hostEventPayload(event, roomById.get(String(event.roomId)), owner)));
    } catch (error) {
        log.error('Event list error', error);
        res.status(400).json({ message: error.message });
    }
}

function eventNotice(change, event) {
    return {
        title: event.title,
        subject: `${change}: ${event.title} - ${formatWhen(event.startAt, event.timezone)}`,
    };
}

async function updateEvent(req, res) {
    try {
        const owner = await authUser(req);
        if (!owner) return res.status(403).json({ message: 'Access denied' });
        const event = await Event.findOne({ _id: req.params.id, userId: String(owner._id) });
        if (!event) return res.status(404).json({ message: 'Event not found' });
        const text = textInput(req.body);
        if (text.error) return res.status(400).json({ message: text.error });
        const schedule = scheduleInput(req.body);
        if (schedule.error) return res.status(400).json({ message: schedule.error });
        const roomType = ROOM_TYPES.has(req.body.roomType) ? req.body.roomType : event.roomType;
        const accessError = roomType !== event.roomType && roomAccessError(owner, { type: roomType });
        if (accessError) return res.status(403).json({ message: accessError });
        const appearance = themeInput(req.body, event.theme);
        if (appearance.error) return res.status(400).json({ message: appearance.error });
        const registration = registrationInput(req.body, event);
        if (registration.error) return res.status(400).json({ message: registration.error });

        if (!registration.registrationEnabled) event.reminders = [];
        else if (!event.registrationEnabled || schedule.startAt.getTime() !== new Date(event.startAt).getTime()) {
            event.reminders = buildEventReminders(schedule.startAt);
        }
        Object.assign(event, {
            title: text.title,
            description: text.description,
            imageUrl: text.imageUrl,
            startAt: schedule.startAt,
            timezone: schedule.timezone,
            duration: schedule.duration,
            roomType,
            theme: appearance.theme,
            published: req.body.published !== false,
            ...registration,
        });
        let room = await Room.findById(event.roomId);
        if (room) {
            const result = await updateRoomAndNotify(
                room,
                {
                    type: roomType,
                    tag: text.title,
                    date: req.body.date,
                    time: req.body.time,
                    timezone: schedule.timezone,
                    startAt: schedule.startAt,
                    duration: schedule.duration,
                },
                eventNotice('Updated', event)
            );
            if (result.error) return res.status(429).json({ message: result.error });
            room = result.room;
        }
        await event.save();
        res.json(hostEventPayload(event, room, owner));
    } catch (error) {
        log.error('Event update error', error);
        res.status(400).json({ message: error.message });
    }
}

async function deleteEvent(req, res) {
    try {
        const owner = await authUser(req);
        if (!owner) return res.status(403).json({ message: 'Access denied' });
        const event = await Event.findOneAndDelete({ _id: req.params.id, userId: String(owner._id) });
        if (!event) return res.status(404).json({ message: 'Event not found' });
        const room = await Room.findById(event.roomId);
        if (room && hasEventEnded(event)) await Room.findByIdAndDelete(room._id);
        else if (room) await deleteRoomAndNotify(room, eventNotice('Canceled', event));
        await EventRegistration.deleteMany({ eventId: event._id });
        res.json({ message: 'Event deleted' });
    } catch (error) {
        log.error('Event delete error', error);
        res.status(400).json({ message: error.message });
    }
}

// Theme for the event page HTML, known before the page loads so visitors never see the wrong colours flash.
// Any failure falls back to the default: the page itself reports unknown links and errors.
async function getEventPageTheme(slug) {
    try {
        const event = await Event.findOne({ slug, published: true }).select('theme').lean();
        return BOOKING_THEMES.includes(event?.theme) ? event.theme : DEFAULT_BOOKING_THEME;
    } catch (error) {
        log.warn('Event page theme lookup failed', error.message);
        return DEFAULT_BOOKING_THEME;
    }
}

async function getPublicEvent(req, res) {
    try {
        const event = await Event.findOne({ slug: req.params.slug, published: true }).lean();
        if (!event || !(await isOwnerEntitled(event.userId))) {
            return res.status(404).json({ message: 'Event not found' });
        }
        const [room, organizer] = await Promise.all([
            Room.findById(event.roomId).lean(),
            User.findById(event.userId).select('username').lean(),
        ]);
        if (!room) return res.status(404).json({ message: 'Event room not found' });
        res.json(publicEventPayload(event, room, organizer));
    } catch (error) {
        log.error('Public event error', error);
        res.status(400).json({ message: error.message });
    }
}

module.exports = {
    authUser,
    eventPayload,
    createEvent,
    listEvents,
    updateEvent,
    deleteEvent,
    getPublicEvent,
    getEventPageTheme,
    localSchedule,
    registrationInput,
    roomUrl,
    scheduleInput,
    textInput,
    themeInput,
};
