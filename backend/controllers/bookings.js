'use strict';

const crypto = require('crypto');
const Booking = require('../models/booking');
const BookingProfile = require('../models/bookingProfile');
const EventType = require('../models/eventType');
const EmailInvitation = require('../models/emailInvitation');
const Room = require('../models/room');
const User = require('../models/users');
const emailQueue = require('../lib/emailQueue');
const { queueCalendarLifecycle } = require('../lib/calendarLifecycle');
const calendarSync = require('../lib/calendarSync');
const webhooks = require('../lib/webhooks');
const bookingReminders = require('../lib/bookingReminders');
const { buildOccupiedStarts, generateAvailableSlots } = require('../common/availability');
const { getZonedParts, normalizeTimezone } = require('../common/schedule');
const emailUtils = require('../common/emailUtils');
const { collectAnswers, formatAnswers, normalizeQuestions } = require('../common/questions');
const { isOwnerEntitled } = require('../middleware/saas');
const { BOOKING_SOURCE, exceedsDailyCap } = require('../lib/invitationLimits');
const { roomAccessError } = require('../common/roomAccess');
const { BOOKING_THEMES, DEFAULT_BOOKING_THEME } = require('../common/bookingThemes');
const config = require('../config');
const logs = require('../common/logs');

const log = new logs('Controllers-bookings');
const MAX_EVENT_TYPES = 20;
const DEFAULT_REMINDER_OFFSETS = [1440, 60];
// Per-meeting-type settings; the host profile keeps the shared ones (link, timezone, weekly hours).
const RULE_FIELDS = [
    'title',
    'description',
    'roomType',
    'durationMinutes',
    'bufferBeforeMinutes',
    'bufferAfterMinutes',
    'minimumNoticeMinutes',
    'bookingWindowDays',
    'reminderOffsets',
    'questions',
];
const ROOM_TYPES = ['P2P', 'SFU', 'C2C', 'BRO', 'CME', 'LK'];
const SLUG_PATTERN = /^[a-z0-9](?:[a-z0-9-]{1,48}[a-z0-9])?$/;
// Path segments used by the booking routes and pages (/book/cancel/:token, /booking/public/:slug/slots).
const RESERVED_SLUGS = new Set(['cancel', 'slots', 'reschedule']);
// Limits how often one booking can be moved, so a guest cannot flood the host with update emails.
const MAX_RESCHEDULES = 5;
const DEFAULT_WEEKLY_HOURS = [1, 2, 3, 4, 5].map((dayOfWeek) => ({
    dayOfWeek,
    intervals: [{ start: '09:00', end: '17:00' }],
}));

function pad(value) {
    return String(value).padStart(2, '0');
}

function localSchedule(instant, timezone) {
    const parts = getZonedParts(instant, timezone);
    return {
        date: `${parts.year}-${pad(parts.month)}-${pad(parts.day)}`,
        time: `${pad(parts.hour)}:${pad(parts.minute)}`,
    };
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

// `profile` is an effective profile (host settings merged with one meeting type).
function publicProfile(profile) {
    return {
        slug: profile.slug,
        eventType: profile.eventTypeSlug,
        displayName: profile.displayName,
        photoUrl: profile.photoUrl || '',
        title: profile.title,
        description: profile.description,
        timezone: profile.timezone,
        durationMinutes: profile.durationMinutes,
        bookingWindowDays: profile.bookingWindowDays,
        questions: profile.questions || [],
    };
}

// Host photo shown on the public pages; only https links, so the page never loads mixed or script content.
function normalizePhotoUrl(value) {
    const url = String(value ?? '').trim();
    if (!url) return '';
    if (url.length > 2048) return null;
    try {
        return new URL(url).protocol === 'https:' ? url : null;
    } catch (_) {
        return null;
    }
}

function publicEventType(type) {
    return {
        slug: type.slug,
        title: type.title,
        description: type.description,
        durationMinutes: type.durationMinutes,
        roomType: type.roomType,
    };
}

function slugify(value, fallback) {
    const slug = String(value || '')
        .toLowerCase()
        .normalize('NFKD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 50)
        .replace(/-+$/, '');
    return slug.length >= 3 && !RESERVED_SLUGS.has(slug) ? slug : fallback;
}

function sortTypes(types) {
    return types.sort(
        (left, right) =>
            (left.position || 0) - (right.position || 0) || new Date(left.createdAt) - new Date(right.createdAt)
    );
}

// Hosts created before meeting types existed get one default type copied from their old profile settings,
// so their existing /book/<slug> link keeps working unchanged.
async function ensureEventTypes(profile) {
    const existing = await EventType.find({ profileId: profile._id }).lean();
    if (existing.length) return sortTypes(existing);
    const defaults = { title: profile.title || 'Meet with me' };
    for (const field of RULE_FIELDS) {
        if (profile[field] !== undefined && profile[field] !== null) defaults[field] = profile[field];
    }
    try {
        await EventType.create({
            ...defaults,
            profileId: profile._id,
            userId: profile.userId,
            slug: slugify(defaults.title, 'meeting'),
            enabled: true,
            position: 0,
        });
    } catch (error) {
        if (error?.code !== 11000) throw error;
    }
    return sortTypes(await EventType.find({ profileId: profile._id }).lean());
}

function effectiveProfile(profile, type) {
    const merged = { ...profile, eventTypeId: type._id, eventTypeSlug: type.slug };
    for (const field of RULE_FIELDS) merged[field] = type[field];
    // Types created before reminders existed use the default schedule.
    if (!Array.isArray(merged.reminderOffsets)) merged.reminderOffsets = [...DEFAULT_REMINDER_OFFSETS];
    return merged;
}

// Resolves /booking/public/:slug[/:type]. Without a type, the first enabled type is used (old links).
async function resolvePublicBooking(slug, typeSlug) {
    const profile = await BookingProfile.findOne({ slug, enabled: true }).lean();
    if (!profile || !(await isOwnerEntitled(profile.userId))) return null;
    const types = (await ensureEventTypes(profile)).filter((type) => type.enabled);
    const type = typeSlug ? types.find((item) => item.slug === String(typeSlug).toLowerCase()) : types[0];
    if (!type) return null;
    return { profile, types, effective: effectiveProfile(profile, type) };
}

function roomsAsBusy(rooms) {
    return rooms.map((room) => {
        const startAt = new Date(room.startAt);
        return {
            startAt,
            endAt: new Date(startAt.getTime() + (Number(room.duration) || 30) * 60000),
        };
    });
}

// Everything that blocks the host between from and to: confirmed bookings, scheduled rooms and busy times
// from connected calendars. A rescheduled booking passes itself as `exclude` so it never blocks its own move.
async function collectBusy(profile, from, to, { exclude, fresh = false } = {}) {
    // Pad the lookup so events that only overlap a slot's buffers are still found.
    const padMs = (profile.durationMinutes + profile.bufferBeforeMinutes + profile.bufferAfterMinutes) * 60000;
    const windowStart = new Date(from.getTime() - padMs);
    const windowEnd = new Date(to.getTime() + padMs);
    const bookingQuery = {
        profileId: profile._id,
        status: 'confirmed',
        occupiedStartAt: { $lt: windowEnd },
        occupiedEndAt: { $gt: windowStart },
    };
    const roomQuery = {
        userId: profile.userId,
        startAt: { $lt: windowEnd, $gte: new Date(windowStart.getTime() - 24 * 60 * 60000) },
    };
    if (exclude) {
        bookingQuery._id = { $ne: exclude._id };
        if (exclude.roomId) roomQuery._id = { $ne: exclude.roomId };
    }
    const [bookings, rooms, calendarBusy] = await Promise.all([
        Booking.find(bookingQuery).select('startAt endAt occupiedStartAt occupiedEndAt').lean(),
        Room.find(roomQuery).select('startAt duration').lean(),
        calendarSync.getBusyIntervals(profile.userId, windowStart, windowEnd, { fresh }),
    ]);
    // The booking's own event in the host calendar shows up as busy with exactly its start and end.
    const ownStart = exclude?.externalEvents?.length ? new Date(exclude.startAt).getTime() : null;
    const ownEnd = ownStart !== null ? new Date(exclude.endAt).getTime() : null;
    const external = calendarBusy.filter(
        (item) => !(item.startAt.getTime() === ownStart && item.endAt.getTime() === ownEnd)
    );
    return [...bookings, ...roomsAsBusy(rooms), ...external];
}

function isSlotAvailable(profile, startAt, busy) {
    return generateAvailableSlots(
        profile,
        new Date(startAt.getTime() - 60000),
        new Date(startAt.getTime() + profile.durationMinutes * 60000 + 60000),
        busy
    ).some((slot) => slot.getTime() === startAt.getTime());
}

function calendarEventDetails(profile, booking, room) {
    return {
        title: `${profile.title} with ${booking.guestName}`,
        description: [
            `Guest: ${booking.guestName} (${booking.guestEmail})`,
            booking.guestNotes ? `Notes: ${booking.guestNotes}` : '',
            formatAnswers(booking.answers),
            room ? `Join: ${roomUrl(room)}` : '',
        ]
            .filter(Boolean)
            .join('\n'),
        location: room ? roomUrl(room) : '',
    };
}

function removeFromCalendars(booking) {
    calendarSync
        .removeBookingFromCalendars(booking)
        .catch((error) => log.warn('Calendar sync for canceled booking failed', error.message));
}

function validTime(value) {
    const match = /^(\d{2}):(\d{2})$/.exec(String(value || ''));
    return !!match && Number(match[1]) < 24 && Number(match[2]) < 60 && Number(match[2]) % 5 === 0;
}

function normalizeIntervals(intervals) {
    if (!Array.isArray(intervals) || intervals.length > 8) return null;
    const normalized = intervals.map((interval) => ({ start: interval.start, end: interval.end }));
    if (
        normalized.some(
            (interval) => !validTime(interval.start) || !validTime(interval.end) || interval.start >= interval.end
        )
    ) {
        return null;
    }
    return normalized;
}

function normalizeWeeklyHours(value) {
    if (!Array.isArray(value)) return null;
    const seen = new Set();
    const result = [];
    for (const day of value) {
        const dayOfWeek = Number(day.dayOfWeek);
        const intervals = normalizeIntervals(day.intervals);
        if (!Number.isInteger(dayOfWeek) || dayOfWeek < 0 || dayOfWeek > 6 || seen.has(dayOfWeek) || !intervals) {
            return null;
        }
        seen.add(dayOfWeek);
        result.push({ dayOfWeek, intervals });
    }
    return result.sort((left, right) => left.dayOfWeek - right.dayOfWeek);
}

function normalizeDateOverrides(value) {
    if (!Array.isArray(value) || value.length > 100) return null;
    const result = [];
    for (const override of value) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(override.date || '')) return null;
        const intervals = normalizeIntervals(override.intervals || []);
        if (!intervals) return null;
        result.push({ date: override.date, available: override.available === true, intervals });
    }
    return result;
}

async function getProfile(req, res) {
    try {
        const user = await authUser(req);
        if (!user) return res.status(403).json({ message: 'Access denied' });
        let profile = await BookingProfile.findOne({ userId: String(user._id) });
        if (!profile) {
            const slugBase = String(user.username || user.email.split('@')[0])
                .toLowerCase()
                .replace(/[^a-z0-9-]+/g, '-')
                .replace(/^-+|-+$/g, '')
                .slice(0, 40);
            profile = await BookingProfile.create({
                userId: String(user._id),
                slug: `${slugBase || 'host'}-${crypto.randomBytes(3).toString('hex')}`,
                displayName: user.username || user.email.split('@')[0],
                // A user limited to some services starts with one of those instead of the default.
                ...(roomAccessError(user, { type: 'P2P' }) ? { roomType: user.allow[0] } : {}),
                weeklyHours: DEFAULT_WEEKLY_HOURS,
            });
        }
        await ensureEventTypes(profile.toObject());
        return res.status(200).json(profile);
    } catch (error) {
        log.error('Get booking profile error', error);
        return res.status(400).json({ message: error.message });
    }
}

async function updateProfile(req, res) {
    try {
        const user = await authUser(req);
        if (!user) return res.status(403).json({ message: 'Access denied' });
        const current = await BookingProfile.findOne({ userId: String(user._id) });
        if (!current) return res.status(404).json({ message: 'Open availability once before saving it' });

        const body = req.body || {};
        const update = {};
        if (body.slug !== undefined) {
            const slug = String(body.slug).trim().toLowerCase();
            if (!SLUG_PATTERN.test(slug) || RESERVED_SLUGS.has(slug)) {
                return res.status(400).json({ message: 'Public link must be 3-50 letters, numbers, or hyphens' });
            }
            update.slug = slug;
        }
        for (const field of ['displayName', 'title', 'description']) {
            if (body[field] !== undefined) update[field] = String(body[field]).trim();
        }
        if (body.photoUrl !== undefined) {
            update.photoUrl = normalizePhotoUrl(body.photoUrl);
            if (update.photoUrl === null) {
                return res
                    .status(400)
                    .json({ message: 'Photo must be an https:// image link (up to 2048 characters)' });
            }
        }
        if (body.theme !== undefined) {
            if (!BOOKING_THEMES.includes(body.theme)) {
                return res.status(400).json({ message: 'Select a valid booking page theme' });
            }
            update.theme = body.theme;
        }
        if (body.timezone !== undefined) {
            update.timezone = normalizeTimezone(body.timezone);
            if (!update.timezone) return res.status(400).json({ message: 'Select a valid IANA timezone' });
        }
        if (body.roomType !== undefined) {
            const accessError = body.roomType !== current.roomType && roomAccessError(user, { type: body.roomType });
            if (accessError) return res.status(403).json({ message: accessError });
            update.roomType = body.roomType;
        }
        const numberFields = {
            durationMinutes: [5, 480],
            bufferBeforeMinutes: [0, 240],
            bufferAfterMinutes: [0, 240],
            minimumNoticeMinutes: [0, 43200],
            bookingWindowDays: [1, 365],
        };
        for (const [field, range] of Object.entries(numberFields)) {
            if (body[field] === undefined) continue;
            const value = Number(body[field]);
            if (
                !Number.isInteger(value) ||
                value < range[0] ||
                value > range[1] ||
                (field !== 'bookingWindowDays' && value % 5 !== 0)
            ) {
                return res.status(400).json({ message: `Invalid ${field}` });
            }
            update[field] = value;
        }
        if (body.weeklyHours !== undefined) {
            update.weeklyHours = normalizeWeeklyHours(body.weeklyHours);
            if (!update.weeklyHours) return res.status(400).json({ message: 'Weekly hours are invalid' });
        }
        if (body.dateOverrides !== undefined) {
            update.dateOverrides = normalizeDateOverrides(body.dateOverrides);
            if (!update.dateOverrides) return res.status(400).json({ message: 'Date overrides are invalid' });
        }
        if (body.enabled !== undefined) update.enabled = body.enabled === true;
        const profile = await BookingProfile.findOneAndUpdate(
            { userId: String(user._id) },
            { $set: update },
            { returnDocument: 'after', runValidators: true }
        );
        return res.status(200).json(profile);
    } catch (error) {
        const status = error && error.code === 11000 ? 409 : 400;
        const message = status === 409 ? 'That public link is already in use' : error.message;
        return res.status(status).json({ message });
    }
}

async function listBookings(req, res) {
    const user = await authUser(req);
    if (!user) return res.status(403).json({ message: 'Access denied' });
    const bookings = await Booking.find({ userId: String(user._id) })
        .select('-occupiedStarts -cancelTokenHash')
        .sort({ startAt: 1 })
        .limit(250)
        .populate({ path: 'roomId', select: 'room type' })
        .populate({ path: 'eventTypeId', select: 'title' })
        .lean();
    return res.status(200).json(
        bookings.map((booking) => ({
            ...booking,
            eventTypeId: booking.eventTypeId ? String(booking.eventTypeId._id) : null,
            eventTypeTitle: booking.eventTypeId?.title || booking.eventTypeTitle || '',
            roomId: booking.roomId ? String(booking.roomId._id) : null,
            roomUrl: booking.roomId ? roomUrl(booking.roomId) : '',
        }))
    );
}

// Theme for the booking page HTML, known before the page loads so guests never see the wrong colours flash.
// Any failure falls back to the default: the page itself reports unknown links and errors.
async function getPageTheme({ slug, token }) {
    try {
        let filter = { slug, enabled: true };
        if (token) {
            const booking = await Booking.findOne({ cancelTokenHash: tokenHash(token) })
                .select('profileId')
                .lean();
            if (!booking) return DEFAULT_BOOKING_THEME;
            filter = { _id: booking.profileId };
        }
        const profile = await BookingProfile.findOne(filter).select('theme').lean();
        return BOOKING_THEMES.includes(profile?.theme) ? profile.theme : DEFAULT_BOOKING_THEME;
    } catch (error) {
        log.warn('Booking page theme lookup failed', error.message);
        return DEFAULT_BOOKING_THEME;
    }
}

async function getPublicProfile(req, res) {
    try {
        const resolved = await resolvePublicBooking(req.params.slug);
        if (!resolved) return res.status(404).json({ message: 'Booking page not found' });
        return res.status(200).json({
            ...publicProfile(resolved.effective),
            eventTypes: resolved.types.map(publicEventType),
        });
    } catch (error) {
        return res.status(400).json({ message: error.message });
    }
}

async function getPublicSlots(req, res) {
    try {
        const resolved = await resolvePublicBooking(req.params.slug, req.params.type);
        if (!resolved) return res.status(404).json({ message: 'Booking page not found' });
        const profile = resolved.effective;
        const from = new Date(req.query.from);
        const to = new Date(req.query.to);
        if (
            !Number.isFinite(from.getTime()) ||
            !Number.isFinite(to.getTime()) ||
            to <= from ||
            to - from > 31 * 86400000
        ) {
            return res.status(400).json({ message: 'Choose a valid date range of up to 31 days' });
        }
        const slots = generateAvailableSlots(profile, from, to, await collectBusy(profile, from, to));
        return res.status(200).json({ profile: publicProfile(profile), slots });
    } catch (error) {
        return res.status(400).json({ message: error.message });
    }
}

async function createBooking(req, res) {
    let booking;
    let room;
    try {
        const resolved = await resolvePublicBooking(req.params.slug, req.params.type);
        if (!resolved) return res.status(404).json({ message: 'Booking page not found' });
        const profile = resolved.effective;
        const organizer = await User.findById(profile.userId).select('email').lean();
        const guestEmail = emailUtils.normalizeEmail(req.body && req.body.email);
        const classified = emailUtils.validateEmailList([guestEmail], { max: 1 });
        const guestName = String((req.body && req.body.name) || '')
            .trim()
            .slice(0, 100);
        const startAt = new Date(req.body && req.body.startAt);
        if (!guestName || classified.valid.length !== 1 || !Number.isFinite(startAt.getTime())) {
            return res.status(400).json({ message: 'Name, valid email, and start time are required' });
        }
        const { answers, error: answersError } = collectAnswers(profile.questions, req.body.answers);
        if (answersError) return res.status(400).json({ message: answersError });

        const busy = await collectBusy(profile, startAt, startAt, { fresh: true });
        const requested = isSlotAvailable(profile, startAt, busy);
        if (!requested) return res.status(409).json({ message: 'That time is no longer available' });

        // One email for the guest and one for the host.
        if ((await exceedsDailyCap(profile.userId, 2, { source: BOOKING_SOURCE })).exceeded) {
            return res.status(429).json({ message: 'The host cannot accept more bookings today' });
        }

        const endAt = new Date(startAt.getTime() + profile.durationMinutes * 60000);
        const occupiedStarts = buildOccupiedStarts(
            startAt,
            profile.durationMinutes,
            profile.bufferBeforeMinutes,
            profile.bufferAfterMinutes
        );
        const cancelToken = crypto.randomBytes(32).toString('hex');
        booking = await Booking.create({
            profileId: profile._id,
            eventTypeId: profile.eventTypeId,
            eventTypeTitle: profile.title,
            userId: profile.userId,
            guestName,
            guestEmail,
            guestNotes: String((req.body && req.body.notes) || '')
                .trim()
                .slice(0, 2000),
            answers,
            startAt,
            endAt,
            occupiedStartAt: occupiedStarts[0],
            occupiedEndAt: new Date(occupiedStarts.at(-1).getTime() + 5 * 60000),
            occupiedStarts,
            timezone: profile.timezone,
            cancelTokenHash: crypto.createHash('sha256').update(cancelToken).digest('hex'),
            manageToken: bookingReminders.encryptManageToken(cancelToken),
            reminders: bookingReminders.buildReminders(profile.reminderOffsets, startAt),
        });

        const schedule = localSchedule(startAt, profile.timezone);
        room = await Room.create({
            userId: profile.userId,
            type: profile.roomType,
            tag: profile.title,
            email: guestEmail,
            date: schedule.date,
            time: schedule.time,
            timezone: profile.timezone,
            startAt,
            duration: profile.durationMinutes,
            room: `booking-${crypto.randomBytes(10).toString('hex')}`,
        });
        booking.roomId = room._id;
        await booking.save();

        const serverUrl = String(process.env.SERVER_URL || config?.OG?.url || '').replace(/\/$/, '');
        const cancelUrl = `${serverUrl}/book/cancel/${cancelToken}`;
        const invitation = {
            kind: 'invitation',
            source: BOOKING_SOURCE,
            userId: profile.userId,
            roomId: String(room._id),
            roomType: room.type,
            room: room.room,
            roomUrl: roomUrl(room),
            date: room.date,
            time: room.time,
            timezone: room.timezone,
            startAt,
            duration: room.duration,
            calendarUid: room.calendarUid,
            calendarSequence: 0,
            subject: `${profile.title} with ${profile.displayName}`,
            message: `Booked by ${guestName}. Reschedule or cancel this booking: ${cancelUrl}`,
            inviterName: profile.displayName,
            recipient: guestEmail,
            attendeeStatus: 'accepted',
            attendeeRespondedAt: new Date(),
        };
        const jobs = [invitation];
        if (organizer?.email && organizer.email.toLowerCase() !== guestEmail) {
            jobs.push({
                ...invitation,
                subject: `New booking: ${profile.title} with ${guestName}`,
                message: [
                    `${guestName} (${guestEmail}) booked this meeting. ${booking.guestNotes || ''}`.trim(),
                    formatAnswers(answers),
                ]
                    .filter(Boolean)
                    .join('\n\n'),
                recipient: organizer.email,
                attendeeStatus: 'accepted',
                attendeeRespondedAt: new Date(),
            });
        }
        await emailQueue.enqueue(jobs);
        // Runs in the background so a slow calendar provider never delays the guest's confirmation.
        calendarSync
            .addBookingToCalendars(booking, calendarEventDetails(profile, booking, room))
            .catch((error) => log.warn('Calendar sync for new booking failed', error.message));
        await webhooks.emit(
            booking.userId,
            'booking.created',
            webhooks.bookingData(booking, { joinUrl: roomUrl(room) })
        );
        return res.status(201).json({
            id: String(booking._id),
            startAt: booking.startAt,
            endAt: booking.endAt,
            timezone: booking.timezone,
            title: profile.title,
            host: profile.displayName,
            roomUrl: roomUrl(room),
            cancelUrl,
        });
    } catch (error) {
        if (room) await Room.deleteOne({ _id: room._id }).catch(() => {});
        if (booking) await Booking.deleteOne({ _id: booking._id }).catch(() => {});
        if (error && error.code === 11000) return res.status(409).json({ message: 'That time was just booked' });
        log.error('Create public booking error', error);
        return res.status(400).json({ message: error.message });
    }
}

function tokenHash(token) {
    return crypto.createHash('sha256').update(String(token)).digest('hex');
}

function bookingDurationMinutes(booking) {
    return Math.round((new Date(booking.endAt).getTime() - new Date(booking.startAt).getTime()) / 60000);
}

// Loads the booking behind a guest management link and decides whether it can still be moved.
async function loadManagedBooking(token) {
    const booking = await Booking.findOne({ cancelTokenHash: tokenHash(token) }).lean();
    if (!booking) return null;
    const hostProfile = await BookingProfile.findById(booking.profileId).lean();
    // Bookings made before meeting types existed belong to the host's first (default) type.
    let type = null;
    if (hostProfile) {
        type = booking.eventTypeId
            ? await EventType.findOne({ _id: booking.eventTypeId, profileId: hostProfile._id }).lean()
            : (await ensureEventTypes(hostProfile))[0];
    }
    const profile = hostProfile && type ? effectiveProfile(hostProfile, type) : hostProfile;
    let rescheduleBlockedReason = null;
    if (booking.status !== 'confirmed') rescheduleBlockedReason = 'This booking has been canceled.';
    else if (new Date(booking.startAt).getTime() <= Date.now()) {
        rescheduleBlockedReason = 'This meeting has already started.';
    } else if ((Number(booking.rescheduleCount) || 0) >= MAX_RESCHEDULES) {
        rescheduleBlockedReason = 'This booking cannot be rescheduled again. Cancel it and book a new time.';
    } else if (!profile?.enabled || !(await isOwnerEntitled(profile.userId))) {
        rescheduleBlockedReason = 'The host is not accepting bookings right now.';
    } else if (!type?.enabled) {
        rescheduleBlockedReason = 'This meeting type is no longer offered. Cancel it and book a new time.';
    }
    // The original meeting length is kept even if the host changed the default duration since.
    const slotProfile = profile ? { ...profile, durationMinutes: bookingDurationMinutes(booking) } : null;
    return { booking, profile, slotProfile, rescheduleBlockedReason };
}

async function getCancellation(req, res) {
    try {
        const managed = await loadManagedBooking(req.params.token);
        if (!managed) return res.status(404).json({ message: 'Booking not found' });
        const { booking, profile, rescheduleBlockedReason } = managed;
        return res.status(200).json({
            status: booking.status,
            startAt: booking.startAt,
            endAt: booking.endAt,
            timezone: booking.timezone,
            title: profile?.title || '',
            host: profile?.displayName || '',
            hostPhotoUrl: profile?.photoUrl || '',
            durationMinutes: bookingDurationMinutes(booking),
            canReschedule: !rescheduleBlockedReason,
            rescheduleBlockedReason,
        });
    } catch (error) {
        return res.status(400).json({ message: error.message });
    }
}

async function getRescheduleSlots(req, res) {
    try {
        const managed = await loadManagedBooking(req.params.token);
        if (!managed) return res.status(404).json({ message: 'Booking not found' });
        const { booking, profile, slotProfile, rescheduleBlockedReason } = managed;
        if (rescheduleBlockedReason) return res.status(409).json({ message: rescheduleBlockedReason });
        const from = new Date(req.query.from);
        const to = new Date(req.query.to);
        if (
            !Number.isFinite(from.getTime()) ||
            !Number.isFinite(to.getTime()) ||
            to <= from ||
            to - from > 31 * 86400000
        ) {
            return res.status(400).json({ message: 'Choose a valid date range of up to 31 days' });
        }
        const busy = await collectBusy(slotProfile, from, to, { exclude: booking });
        const currentStart = new Date(booking.startAt).getTime();
        const slots = generateAvailableSlots(slotProfile, from, to, busy).filter(
            (slot) => slot.getTime() !== currentStart
        );
        return res.status(200).json({
            profile: { ...publicProfile(profile), durationMinutes: slotProfile.durationMinutes },
            currentStartAt: booking.startAt,
            slots,
        });
    } catch (error) {
        return res.status(400).json({ message: error.message });
    }
}

async function syncRescheduledBooking(booking, profile, room) {
    await calendarSync.removeBookingFromCalendars(booking);
    await calendarSync.addBookingToCalendars(booking, calendarEventDetails(profile, booking, room));
}

async function rescheduleBooking(req, res) {
    try {
        const managed = await loadManagedBooking(req.params.token);
        if (!managed) return res.status(404).json({ message: 'Booking not found' });
        const { booking, profile, slotProfile, rescheduleBlockedReason } = managed;
        if (rescheduleBlockedReason) return res.status(409).json({ message: rescheduleBlockedReason });
        const startAt = new Date(req.body && req.body.startAt);
        if (!Number.isFinite(startAt.getTime())) return res.status(400).json({ message: 'Choose a new time' });
        if (startAt.getTime() === new Date(booking.startAt).getTime()) {
            return res.status(400).json({ message: 'Choose a different time than the current one' });
        }

        const busy = await collectBusy(slotProfile, startAt, startAt, { exclude: booking, fresh: true });
        if (!isSlotAvailable(slotProfile, startAt, busy)) {
            return res.status(409).json({ message: 'That time is no longer available' });
        }

        const duration = slotProfile.durationMinutes;
        const occupiedStarts = buildOccupiedStarts(
            startAt,
            duration,
            profile.bufferBeforeMinutes,
            profile.bufferAfterMinutes
        );
        // Conditional on the old start time, so two concurrent reschedules cannot both win.
        const updated = await Booking.findOneAndUpdate(
            { _id: booking._id, status: 'confirmed', startAt: booking.startAt },
            {
                $set: {
                    startAt,
                    endAt: new Date(startAt.getTime() + duration * 60000),
                    occupiedStartAt: occupiedStarts[0],
                    occupiedEndAt: new Date(occupiedStarts.at(-1).getTime() + 5 * 60000),
                    occupiedStarts,
                    rescheduledAt: new Date(),
                    reminders: bookingReminders.buildReminders(slotProfile.reminderOffsets, startAt),
                },
                $inc: { rescheduleCount: 1 },
            },
            { returnDocument: 'after' }
        );
        if (!updated) return res.status(409).json({ message: 'This booking was just changed. Reload the page.' });

        const room = booking.roomId ? await Room.findById(booking.roomId) : null;
        if (room) {
            const timezone = room.timezone || profile.timezone;
            const schedule = localSchedule(startAt, timezone);
            room.date = schedule.date;
            room.time = schedule.time;
            room.startAt = startAt;
            room.duration = duration;
            room.calendarSequence = Number(room.calendarSequence) + 1;
            await room.save();
            const when = new Intl.DateTimeFormat('en-GB', {
                timeZone: timezone,
                dateStyle: 'full',
                timeStyle: 'short',
            }).format(startAt);
            await queueCalendarLifecycle(
                room,
                'update',
                `${booking.guestName} rescheduled this meeting to ${when} (${timezone}).`,
                `Rescheduled: ${profile.title} with ${profile.displayName} - ${when}`,
                { source: BOOKING_SOURCE }
            );
        }
        syncRescheduledBooking(updated, profile, room).catch((error) =>
            log.warn('Calendar sync for rescheduled booking failed', error.message)
        );
        await webhooks.emit(
            updated.userId,
            'booking.rescheduled',
            webhooks.bookingData(updated, {
                joinUrl: room ? roomUrl(room) : '',
                previousStartAt: booking.startAt,
            })
        );
        log.info('Booking rescheduled by guest', { bookingId: String(booking._id) });
        return res.status(200).json({
            startAt: updated.startAt,
            endAt: updated.endAt,
            timezone: updated.timezone,
            title: profile.title,
            host: profile.displayName,
            roomUrl: room ? roomUrl(room) : '',
        });
    } catch (error) {
        if (error && error.code === 11000) return res.status(409).json({ message: 'That time was just booked' });
        log.error('Reschedule booking error', error);
        return res.status(400).json({ message: error.message });
    }
}

async function cancelBooking(req, res) {
    try {
        const booking = await Booking.findOneAndUpdate(
            { cancelTokenHash: tokenHash(req.params.token), status: 'confirmed' },
            { $set: { status: 'canceled', canceledAt: new Date() }, $unset: { occupiedStarts: 1 } },
            { returnDocument: 'after' }
        ).select('+cancelTokenHash');
        if (!booking) return res.status(404).json({ message: 'Active booking not found' });
        const room = await Room.findById(booking.roomId);
        if (room) {
            room.calendarSequence = Number(room.calendarSequence) + 1;
            await room.save();
            await queueCalendarLifecycle(room, 'cancellation', undefined, undefined, { source: BOOKING_SOURCE });
            await Room.deleteOne({ _id: room._id });
        }
        removeFromCalendars(booking);
        await webhooks.emit(booking.userId, 'booking.canceled', webhooks.bookingData(booking, { canceledBy: 'guest' }));
        return res.status(200).json({ message: 'Booking canceled' });
    } catch (error) {
        return res.status(400).json({ message: error.message });
    }
}

async function deleteManagedBooking(req, res) {
    try {
        const user = await authUser(req);
        if (!user) return res.status(403).json({ message: 'Access denied' });
        if (req.body?.reason !== undefined && typeof req.body.reason !== 'string') {
            return res.status(400).json({ message: 'Cancellation reason must be text' });
        }
        const reason = String(req.body?.reason || '').trim();
        if (reason.length > 500) {
            return res.status(400).json({ message: 'Cancellation reason must be 500 characters or fewer' });
        }
        const booking = await Booking.findOneAndUpdate(
            { _id: req.params.id, userId: String(user._id), status: 'confirmed' },
            { $set: { status: 'canceled', canceledAt: new Date() }, $unset: { occupiedStarts: 1 } },
            { returnDocument: 'after' }
        );
        if (!booking) return res.status(404).json({ message: 'Active booking not found' });
        const room = await Room.findById(booking.roomId);
        if (room) {
            room.calendarSequence = Number(room.calendarSequence) + 1;
            await room.save();
            await queueCalendarLifecycle(room, 'cancellation', reason ? `Cancellation reason: ${reason}` : undefined);
            await Room.deleteOne({ _id: room._id });
        }
        removeFromCalendars(booking);
        await webhooks.emit(
            booking.userId,
            'booking.canceled',
            webhooks.bookingData(booking, { canceledBy: 'host', reason })
        );
        return res.status(200).json({ message: 'Booking deleted' });
    } catch (error) {
        return res.status(400).json({ message: error.message });
    }
}

const RULE_RANGES = {
    durationMinutes: [5, 480],
    bufferBeforeMinutes: [0, 240],
    bufferAfterMinutes: [0, 240],
    minimumNoticeMinutes: [0, 43200],
    bookingWindowDays: [1, 365],
};

// Validates meeting type settings; returns { update } or { error }.
function normalizeEventType(body, { creating = false } = {}) {
    const update = {};
    if (body.title !== undefined || creating) {
        const title = String(body.title ?? '').trim();
        if (!title || title.length > 120) return { error: 'Title is required (up to 120 characters)' };
        update.title = title;
    }
    if (body.slug !== undefined) {
        const slug = String(body.slug).trim().toLowerCase();
        if (!SLUG_PATTERN.test(slug) || RESERVED_SLUGS.has(slug)) {
            return { error: 'Link must be 3-50 letters, numbers, or hyphens' };
        }
        update.slug = slug;
    }
    if (body.description !== undefined) {
        const description = String(body.description).trim();
        if (description.length > 1000) return { error: 'Description must be 1000 characters or fewer' };
        update.description = description;
    }
    if (body.roomType !== undefined) {
        if (!ROOM_TYPES.includes(body.roomType)) return { error: 'Select a valid service' };
        update.roomType = body.roomType;
    }
    for (const [field, range] of Object.entries(RULE_RANGES)) {
        if (body[field] === undefined) continue;
        const value = Number(body[field]);
        if (
            !Number.isInteger(value) ||
            value < range[0] ||
            value > range[1] ||
            (field !== 'bookingWindowDays' && value % 5 !== 0)
        ) {
            return { error: `Invalid ${field}` };
        }
        update[field] = value;
    }
    if (body.reminderOffsets !== undefined) {
        const offsets = bookingReminders.normalizeReminderOffsets(body.reminderOffsets);
        if (!offsets) return { error: 'Invalid reminders' };
        update.reminderOffsets = offsets;
    }
    if (body.questions !== undefined) {
        const { questions, error } = normalizeQuestions(body.questions);
        if (error) return { error };
        update.questions = questions;
    }
    if (body.enabled !== undefined) {
        if (typeof body.enabled !== 'boolean') return { error: 'Invalid enabled' };
        update.enabled = body.enabled;
    }
    if (body.position !== undefined) {
        const position = Number(body.position);
        if (!Number.isInteger(position) || position < 0 || position > 1000) return { error: 'Invalid position' };
        update.position = position;
    }
    return { update };
}

async function hostProfile(req) {
    const user = await authUser(req);
    if (!user) return null;
    return BookingProfile.findOne({ userId: String(user._id) }).lean();
}

async function eventTypeAccessError(req, roomType) {
    return roomType === undefined ? null : roomAccessError(await authUser(req), { type: roomType });
}

function eventTypeConflict(res, error) {
    if (error?.code === 11000)
        return res.status(409).json({ message: 'You already have a meeting type with that link' });
    log.error('Meeting type error', error);
    return res.status(400).json({ message: error.message });
}

async function listEventTypes(req, res) {
    try {
        const profile = await hostProfile(req);
        if (!profile) return res.status(404).json({ message: 'Open availability once before adding meeting types' });
        return res.status(200).json(await ensureEventTypes(profile));
    } catch (error) {
        return eventTypeConflict(res, error);
    }
}

async function createEventType(req, res) {
    try {
        const profile = await hostProfile(req);
        if (!profile) return res.status(404).json({ message: 'Open availability once before adding meeting types' });
        const types = await ensureEventTypes(profile);
        if (types.length >= MAX_EVENT_TYPES) {
            return res.status(400).json({ message: `You can create up to ${MAX_EVENT_TYPES} meeting types` });
        }
        const { update, error } = normalizeEventType(req.body || {}, { creating: true });
        if (error) return res.status(400).json({ message: error });
        if (!update.roomType) update.roomType = profile.roomType;
        const accessError = await eventTypeAccessError(req, update.roomType);
        if (accessError) return res.status(403).json({ message: accessError });
        if (!update.slug) {
            const taken = new Set(types.map((type) => type.slug));
            const base = slugify(update.title, 'meeting');
            let slug = base;
            for (let index = 2; taken.has(slug); index++) slug = `${base.slice(0, 45)}-${index}`;
            update.slug = slug;
        }
        const type = await EventType.create({
            position: Math.max(0, ...types.map((item) => item.position || 0)) + 1,
            ...update,
            profileId: profile._id,
            userId: profile.userId,
        });
        return res.status(201).json(type);
    } catch (error) {
        return eventTypeConflict(res, error);
    }
}

async function updateEventType(req, res) {
    try {
        const profile = await hostProfile(req);
        if (!profile) return res.status(403).json({ message: 'Access denied' });
        const { update, error } = normalizeEventType(req.body || {});
        if (error) return res.status(400).json({ message: error });
        const accessError = await eventTypeAccessError(req, update.roomType);
        if (accessError) {
            // Types that already use this service can still be edited.
            const existing = await EventType.findOne({ _id: req.params.id, profileId: profile._id }).lean();
            if (existing?.roomType !== update.roomType) return res.status(403).json({ message: accessError });
        }
        if (update.enabled === false) {
            const othersEnabled = await EventType.countDocuments({
                profileId: profile._id,
                enabled: true,
                _id: { $ne: req.params.id },
            });
            if (!othersEnabled)
                return res.status(400).json({
                    message:
                        'This is your only active meeting type. To pause your booking page, turn off Accept bookings at the top instead.',
                });
        }
        const type = await EventType.findOneAndUpdate(
            { _id: req.params.id, profileId: profile._id },
            { $set: update },
            { returnDocument: 'after', runValidators: true }
        );
        if (!type) return res.status(404).json({ message: 'Meeting type not found' });
        return res.status(200).json(type);
    } catch (error) {
        return eventTypeConflict(res, error);
    }
}

// Existing bookings of a deleted type stay valid; they can still be canceled but no longer rescheduled.
async function deleteEventType(req, res) {
    try {
        const profile = await hostProfile(req);
        if (!profile) return res.status(403).json({ message: 'Access denied' });
        const types = await ensureEventTypes(profile);
        const type = types.find((item) => String(item._id) === String(req.params.id));
        if (!type) return res.status(404).json({ message: 'Meeting type not found' });
        if (types.length === 1) {
            return res
                .status(400)
                .json({ message: 'This is your only meeting type. Edit it instead, or create another one first.' });
        }
        if (type.enabled && !types.some((item) => item.enabled && item !== type)) {
            return res.status(400).json({
                message:
                    'This is your only active meeting type. To pause your booking page, turn off Accept bookings at the top instead.',
            });
        }
        await EventType.deleteOne({ _id: type._id, profileId: profile._id });
        return res.status(200).json({ message: 'Meeting type deleted' });
    } catch (error) {
        return eventTypeConflict(res, error);
    }
}

module.exports = {
    getProfile,
    updateProfile,
    listEventTypes,
    createEventType,
    updateEventType,
    deleteEventType,
    listBookings,
    getPageTheme,
    getPublicProfile,
    getPublicSlots,
    createBooking,
    getCancellation,
    getRescheduleSlots,
    rescheduleBooking,
    cancelBooking,
    deleteManagedBooking,
};
