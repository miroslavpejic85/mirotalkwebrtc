'use strict';

// Reminder emails for public bookings (e.g. 24 h and 1 h before), sent to the guest and the host through the
// existing email queue. Each booking stores its own reminder schedule, which moves when it is rescheduled.

const { setTimeout: sleep } = require('timers/promises');
const Booking = require('../models/booking');
const BookingProfile = require('../models/bookingProfile');
const EventType = require('../models/eventType');
const Room = require('../models/room');
const User = require('../models/users');
const emailQueue = require('./emailQueue');
const { BOOKING_SOURCE } = require('./invitationLimits');
const { isOwnerEntitled } = require('../middleware/saas');
const config = require('../config');
const { encryptPayload, decryptPayload } = require('../common/tokenPayload');
const logs = require('../common/logs');

const log = new logs('BookingReminders');

const ENABLED =
    process.env.EMAIL_INVITATION_SERVER_SIDE === 'true' && process.env.EMAIL_INVITATION_REMINDERS !== 'false';
const POLL_MS = Math.max(15000, Number(process.env.EMAIL_INVITATION_REMINDER_POLL_MS) || 60000);
const TOKEN_CONTEXT = 'mirotalkwebrtc:booking-manage-token';
// A reminder that would arrive less than this long after booking is pointless (the guest just booked).
const MIN_LEAD_MS = 10 * 60000;
const ALLOWED_OFFSETS = [15, 30, 60, 120, 240, 1440, 2880];

let timer = null;
let running = false;

function normalizeReminderOffsets(value) {
    if (!Array.isArray(value) || value.length > 3) return null;
    const offsets = [...new Set(value.map(Number))];
    if (offsets.some((offset) => !ALLOWED_OFFSETS.includes(offset))) return null;
    return offsets.sort((left, right) => right - left);
}

function buildReminders(offsets, startAt, now = new Date()) {
    const start = new Date(startAt).getTime();
    return (offsets || [])
        .map((offsetMinutes) => ({
            offsetMinutes,
            scheduledFor: new Date(start - offsetMinutes * 60000),
            status: 'pending',
        }))
        .filter((reminder) => reminder.scheduledFor.getTime() - now.getTime() >= MIN_LEAD_MS);
}

function encryptManageToken(token) {
    return encryptPayload(token, process.env.JWT_KEY, TOKEN_CONTEXT);
}

function manageUrl(encrypted) {
    if (!encrypted) return '';
    try {
        const token = decryptPayload(encrypted, process.env.JWT_KEY, TOKEN_CONTEXT);
        const serverUrl = String(process.env.SERVER_URL || config?.OG?.url || '').replace(/\/$/, '');
        return `${serverUrl}/book/cancel/${token}`;
    } catch (_) {
        return '';
    }
}

function buildRoomUrl(room) {
    const value = encodeURIComponent(room.room);
    const services = config.MiroTalk || {};
    if (room.type === 'P2P') return `${services.P2P?.Join}${value}`;
    if (room.type === 'SFU') return `${services.SFU?.Join}?room=${value}`;
    if (room.type === 'C2C') return `${services.C2C?.Room}${value}`;
    if (room.type === 'BRO') return `${services.BRO?.Viewer}${value}`;
    if (room.type === 'CME') return `${services.CME?.Room}${value}`;
    if (room.type === 'LK') return `${services.LK?.Room}${value}`;
    return '';
}

function formatWhen(startAt, timezone) {
    try {
        return new Intl.DateTimeFormat('en-GB', { timeZone: timezone, dateStyle: 'full', timeStyle: 'short' }).format(
            new Date(startAt)
        );
    } catch (_) {
        return new Date(startAt).toISOString();
    }
}

function leadLabel(offsetMinutes) {
    if (offsetMinutes % 1440 === 0) return offsetMinutes === 1440 ? 'tomorrow' : `in ${offsetMinutes / 1440} days`;
    if (offsetMinutes % 60 === 0) return offsetMinutes === 60 ? 'in 1 hour' : `in ${offsetMinutes / 60} hours`;
    return `in ${offsetMinutes} minutes`;
}

async function buildJobs(booking, reminder) {
    const [room, profile, type, host] = await Promise.all([
        booking.roomId ? Room.findById(booking.roomId).lean() : null,
        BookingProfile.findById(booking.profileId).select('displayName').lean(),
        booking.eventTypeId ? EventType.findById(booking.eventTypeId).select('title').lean() : null,
        User.findById(booking.userId).select('email').lean(),
    ]);
    const roomUrl = room ? buildRoomUrl(room) : '';
    if (!room || !roomUrl) return [];
    const title = type?.title || booking.eventTypeTitle || 'Meeting';
    const hostName = profile?.displayName || '';
    const when = formatWhen(booking.startAt, room.timezone || booking.timezone);
    const lead = leadLabel(reminder.offsetMinutes);
    const base = {
        kind: 'reminder',
        source: BOOKING_SOURCE,
        userId: booking.userId,
        roomId: String(room._id),
        roomType: room.type,
        room: room.room,
        roomUrl,
        date: room.date,
        time: room.time,
        timezone: room.timezone,
        startAt: booking.startAt,
        duration: room.duration || undefined,
        calendarUid: room.calendarUid,
        calendarSequence: room.calendarSequence,
        inviterName: hostName,
    };
    const link = manageUrl(booking.manageToken);
    const jobs = [
        {
            ...base,
            recipient: booking.guestEmail,
            subject: `Reminder: ${title} with ${hostName} ${lead} - ${when}`,
            message: link ? `Need to change it? Reschedule or cancel: ${link}` : undefined,
        },
    ];
    if (host?.email && host.email.toLowerCase() !== booking.guestEmail) {
        jobs.push({
            ...base,
            recipient: host.email,
            subject: `Reminder: ${title} with ${booking.guestName} ${lead} - ${when}`,
            message: `${booking.guestName} (${booking.guestEmail}) booked this meeting.`,
        });
    }
    return jobs;
}

// Claims one due reminder atomically, so two schedulers (or ticks) never send it twice.
async function dispatch(booking, reminder) {
    const claimed = await Booking.updateOne(
        { _id: booking._id, status: 'confirmed', startAt: booking.startAt },
        { $set: { 'reminders.$[item].status': 'queued' } },
        {
            arrayFilters: [
                {
                    'item.offsetMinutes': reminder.offsetMinutes,
                    'item.scheduledFor': reminder.scheduledFor,
                    'item.status': 'pending',
                },
            ],
        }
    );
    if (!claimed.modifiedCount) return 0;
    const jobs = await buildJobs(booking, reminder);
    if (!jobs.length) return 0;
    return emailQueue.enqueue(jobs);
}

async function tick(now = new Date()) {
    if (running) return 0;
    running = true;
    let queued = 0;
    try {
        const bookings = await Booking.find({
            status: 'confirmed',
            reminders: { $elemMatch: { status: 'pending', scheduledFor: { $lte: now } } },
        })
            .select('+manageToken')
            .lean();
        for (const booking of bookings) {
            for (const reminder of booking.reminders) {
                if (reminder.status !== 'pending' || new Date(reminder.scheduledFor) > now) continue;
                try {
                    // The meeting already started (e.g. the server was down), or the host account is no longer active.
                    if (new Date(booking.startAt) <= now || !(await isOwnerEntitled(booking.userId))) {
                        await Booking.updateOne(
                            { _id: booking._id },
                            { $set: { 'reminders.$[item].status': 'skipped' } },
                            { arrayFilters: [{ 'item.status': 'pending', 'item.scheduledFor': reminder.scheduledFor }] }
                        );
                        continue;
                    }
                    queued += await dispatch(booking, reminder);
                } catch (error) {
                    log.error('Booking reminder error', { bookingId: String(booking._id), error: error.message });
                }
            }
        }
        if (queued) log.info('Booking reminders queued', { queued });
    } catch (error) {
        log.error('Booking reminder tick error', { error: error.message });
    } finally {
        running = false;
    }
    return queued;
}

function start() {
    if (!ENABLED) {
        log.debug('Booking reminders disabled');
        return;
    }
    if (timer) return;
    log.info('Booking reminder scheduler starting', { pollMs: POLL_MS });
    timer = setInterval(() => tick().catch((error) => log.error('Unhandled booking reminder error', error)), POLL_MS);
    if (timer.unref) timer.unref();
}

async function stop() {
    if (timer) clearInterval(timer);
    timer = null;
    // Let the current run finish, so its work is not lost or repeated after a restart.
    while (running) await sleep(50);
}

module.exports = {
    ALLOWED_OFFSETS,
    normalizeReminderOffsets,
    buildReminders,
    encryptManageToken,
    formatWhen,
    leadLabel,
    manageUrl,
    tick,
    start,
    stop,
};
