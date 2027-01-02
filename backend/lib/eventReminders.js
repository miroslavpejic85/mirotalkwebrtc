'use strict';

// Reminder emails for events with registration, 24 h and 1 h before, sent to everyone registered at that moment.
// The event stores one schedule for all, which is rebuilt when the event moves.

const { setTimeout: sleep } = require('timers/promises');
const Event = require('../models/event');
const EventRegistration = require('../models/eventRegistration');
const Room = require('../models/room');
const emailQueue = require('./emailQueue');
const { buildReminders, formatWhen, leadLabel } = require('./bookingReminders');
const { eventEmailJob, findHost, manageUrl } = require('./eventRegistrations');
const { isOwnerEntitled } = require('../middleware/saas');
const logs = require('../common/logs');

const log = new logs('EventReminders');

const ENABLED =
    process.env.EMAIL_INVITATION_SERVER_SIDE === 'true' && process.env.EMAIL_INVITATION_REMINDERS !== 'false';
const POLL_MS = Math.max(15000, Number(process.env.EMAIL_INVITATION_REMINDER_POLL_MS) || 60000);
const REMINDER_OFFSETS = [1440, 60];

let timer = null;
let running = false;

function buildEventReminders(startAt, now) {
    return buildReminders(REMINDER_OFFSETS, startAt, now);
}

async function buildJobs(event, reminder) {
    const [room, host, registrations] = await Promise.all([
        Room.findById(event.roomId).lean(),
        findHost(event),
        EventRegistration.find({ eventId: event._id, status: 'confirmed' }).lean(),
    ]);
    if (!room) return [];
    const subject = `Reminder: ${event.title} ${leadLabel(reminder.offsetMinutes)} - ${formatWhen(event.startAt, event.timezone)}`;
    return registrations.map((registration) =>
        eventEmailJob(event, room, host, registration.email, {
            kind: 'reminder',
            subject,
            message: `Can't make it? Cancel your registration: ${manageUrl(registration)}`,
        })
    );
}

// Claims one due reminder atomically, so two schedulers (or ticks) never send it twice.
async function claim(event, reminder, status) {
    const claimed = await Event.updateOne(
        { _id: event._id, startAt: event.startAt },
        { $set: { 'reminders.$[item].status': status } },
        { arrayFilters: [{ 'item.status': 'pending', 'item.scheduledFor': reminder.scheduledFor }] }
    );
    return claimed.modifiedCount > 0;
}

async function dispatch(event, reminder, now) {
    // The event already started (e.g. the server was down), or the host account is no longer active.
    if (new Date(event.startAt) <= now || !(await isOwnerEntitled(event.userId))) {
        await claim(event, reminder, 'skipped');
        return 0;
    }
    if (!(await claim(event, reminder, 'queued'))) return 0;
    return emailQueue.enqueue(await buildJobs(event, reminder));
}

async function tick(now = new Date()) {
    if (running) return 0;
    running = true;
    let queued = 0;
    try {
        const events = await Event.find({
            registrationEnabled: true,
            reminders: { $elemMatch: { status: 'pending', scheduledFor: { $lte: now } } },
        }).lean();
        for (const event of events) {
            for (const reminder of event.reminders) {
                if (reminder.status !== 'pending' || new Date(reminder.scheduledFor) > now) continue;
                try {
                    queued += await dispatch(event, reminder, now);
                } catch (error) {
                    log.error('Event reminder error', { eventId: String(event._id), error: error.message });
                }
            }
        }
        if (queued) log.info('Event reminders queued', { queued });
    } catch (error) {
        log.error('Event reminder tick error', { error: error.message });
    } finally {
        running = false;
    }
    return queued;
}

function start() {
    if (!ENABLED) {
        log.debug('Event reminders disabled');
        return;
    }
    if (timer) return;
    log.info('Event reminder scheduler starting', { pollMs: POLL_MS });
    timer = setInterval(() => tick().catch((error) => log.error('Unhandled event reminder error', error)), POLL_MS);
    if (timer.unref) timer.unref();
}

async function stop() {
    if (timer) clearInterval(timer);
    timer = null;
    // Let the current run finish, so its work is not lost or repeated after a restart.
    while (running) await sleep(50);
}

module.exports = { buildEventReminders, start, stop, tick };
