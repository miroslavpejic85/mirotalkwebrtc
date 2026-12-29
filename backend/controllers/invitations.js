'use strict';

const Room = require('../models/room');
const crypto = require('crypto');
const mongoose = require('mongoose');
const User = require('../models/users');
const EmailInvitation = require('../models/emailInvitation');
const utils = require('../common/utils');
const emailUtils = require('../common/emailUtils');
const emailQueue = require('../lib/emailQueue');
const { computeReminderAt } = require('../lib/roomReminders');
const { normalizeTimezone, zonedDateTimeToUtc } = require('../common/schedule');
const { ensureCalendarIdentity } = require('../lib/calendarLifecycle');
const config = require('../config');
const { isDemoUser } = require('../middleware/saas');
const logs = require('../common/logs');

const log = new logs('Controllers-invitations');

const MAX_RECIPIENTS = Number(process.env.EMAIL_INVITATION_MAX_RECIPIENTS) || 50;
const DAILY_CAP = Number(process.env.EMAIL_INVITATION_DAILY_CAP_PER_USER) || 500;
const ATTENDEE_STATUSES = new Set(['invited', 'accepted', 'tentative', 'declined']);

async function getAuthUserId(req) {
    if (!req.user) return null;
    const { email, username } = req.user;
    const user = await User.findOne({ email, username }).select('_id').lean();
    return user ? String(user._id) : null;
}

async function ensureOwnerOrAdmin(req, res, targetUserId) {
    const isAdmin = await utils.isAdmin(req.user.email, req.user.username, req.user.password);
    if (isAdmin) return { ok: true, authUserId: await getAuthUserId(req), isAdmin: true };
    const authUserId = await getAuthUserId(req);
    if (!authUserId || authUserId !== String(targetUserId)) {
        res.status(403).json({ message: 'Access denied' });
        return { ok: false };
    }
    return { ok: true, authUserId, isAdmin: false };
}

function summarizeInvitationHistory(jobs, calendarUid) {
    const attendees = new Map();
    const counts = {
        attendees: 0,
        invited: 0,
        accepted: 0,
        tentative: 0,
        declined: 0,
        pending: 0,
        sent: 0,
        failed: 0,
    };

    for (const job of jobs) {
        if (calendarUid && job.calendarUid !== calendarUid) continue;
        if (!attendees.has(job.recipient)) {
            const deliveryStatus = job.status === 'dead' ? 'failed' : job.status;
            const attendeeStatus = job.attendeeStatus || 'invited';
            attendees.set(job.recipient, {
                email: job.recipient,
                attendeeStatus,
                attendeeRespondedAt: job.attendeeRespondedAt || null,
                deliveryStatus,
                calendarStatus: job.kind === 'cancellation' && job.status === 'sent' ? 'canceled' : 'active',
                lastKind: job.kind,
                lastActivityAt: job.sentAt || job.updatedAt || job.createdAt,
                lastError: job.lastError || null,
            });
        } else if (
            attendees.get(job.recipient).attendeeStatus === 'invited' &&
            job.attendeeStatus &&
            job.attendeeStatus !== 'invited'
        ) {
            attendees.get(job.recipient).attendeeStatus = job.attendeeStatus;
            attendees.get(job.recipient).attendeeRespondedAt = job.attendeeRespondedAt || null;
        }
    }

    const attendeeList = [...attendees.values()];
    counts.attendees = attendeeList.length;
    for (const attendee of attendeeList) {
        counts[attendee.attendeeStatus]++;
        if (attendee.deliveryStatus === 'sent') counts.sent++;
        else if (['pending', 'sending'].includes(attendee.deliveryStatus)) counts.pending++;
        else if (attendee.deliveryStatus === 'failed') counts.failed++;
    }

    return { attendees: attendeeList, counts };
}

async function getRoomInvitationHistory(req, res) {
    try {
        const room = await Room.findById(req.params.id).select('userId room tag calendarUid').lean();
        if (!room) return res.status(404).json({ message: 'Room not found' });
        const auth = await ensureOwnerOrAdmin(req, res, room.userId);
        if (!auth.ok) return;

        const jobs = await EmailInvitation.find({ roomId: String(room._id) })
            .sort({ createdAt: -1 })
            .limit(250)
            .select(
                'kind recipient attendeeStatus attendeeRespondedAt status attempts lastError createdAt updatedAt sentAt calendarUid calendarSequence subject'
            )
            .lean();
        const summary = summarizeInvitationHistory(jobs, room.calendarUid);
        return res.status(200).json({
            room: { id: String(room._id), name: room.room, tag: room.tag },
            ...summary,
            history: jobs.map((job) => ({
                id: String(job._id),
                kind: job.kind,
                recipient: job.recipient,
                status: job.status === 'dead' ? 'failed' : job.status,
                attempts: job.attempts || 0,
                lastError: job.lastError || null,
                subject: job.subject,
                calendarSequence: job.calendarSequence || 0,
                createdAt: job.createdAt,
                sentAt: job.sentAt || null,
            })),
        });
    } catch (error) {
        log.error('Room invitation history error', error);
        return res.status(400).json({ message: error.message });
    }
}

async function setRoomAttendeeStatus(req, res) {
    try {
        const room = await Room.findById(req.params.id).select('userId calendarUid').lean();
        if (!room) return res.status(404).json({ message: 'Room not found' });
        const auth = await ensureOwnerOrAdmin(req, res, room.userId);
        if (!auth.ok) return;

        const recipient = emailUtils.normalizeEmail(req.body && req.body.recipient);
        const attendeeStatus = req.body && req.body.status;
        if (!recipient || !ATTENDEE_STATUSES.has(attendeeStatus)) {
            return res.status(400).json({ message: 'A valid recipient and attendee status are required' });
        }

        const result = await EmailInvitation.updateMany(
            { roomId: String(room._id), calendarUid: room.calendarUid, recipient },
            {
                $set: {
                    attendeeStatus,
                    attendeeRespondedAt: attendeeStatus === 'invited' ? null : new Date(),
                },
            }
        );
        if (result.matchedCount === 0) {
            return res.status(404).json({ message: 'Attendee not found for this room invitation' });
        }
        return res.status(200).json({ recipient, status: attendeeStatus });
    } catch (error) {
        log.error('Set room attendee status error', error);
        return res.status(400).json({ message: error.message });
    }
}

/**
 * Build the join URL server-side from config + the persisted room record.
 * Never trust a client-supplied URL — recipients should land on the same room
 * the inviter actually owns.
 */
function buildRoomUrl(room) {
    const r = encodeURIComponent(room.room);
    switch (room.type) {
        case 'P2P':
            return `${config.MiroTalk.P2P.Join}${r}`;
        case 'SFU':
            return `${config.MiroTalk.SFU.Join}?room=${r}`;
        case 'C2C':
            return `${config.MiroTalk.C2C.Room}${r}`;
        case 'BRO':
            return `${config.MiroTalk.BRO.Viewer}${r}`;
        case 'CME':
            return `${config.MiroTalk.CME.Room}${r}`;
        case 'LK':
            return `${config.MiroTalk.LK.Room}${r}`;
        default:
            return '';
    }
}

async function sendRoomInvitation(req, res) {
    try {
        if (!config.EMAIL_INVITATION || !config.EMAIL_INVITATION.serverSide) {
            return res.status(403).json({ message: 'Server-side email invitations are disabled' });
        }

        // In SaaS mode the shared demo account cannot dispatch real emails
        // (spam/abuse prevention); server-side invitations are reserved for
        // subscribed plans and admin accounts.
        if (config.SAAS && config.SAAS.enabled && isDemoUser(req.user)) {
            return res.status(403).json({
                code: 'SUBSCRIPTION_REQUIRED',
                message: 'Server-side email invitations are available on a paid plan',
            });
        }

        const { roomId, recipients, subject, message } = req.body || {};
        if (!roomId) {
            return res.status(400).json({ message: 'roomId is required' });
        }
        if (!mongoose.isObjectIdOrHexString(roomId)) {
            return res.status(400).json({ message: 'Invalid roomId' });
        }

        const room = await Room.findById(roomId);
        if (!room) {
            return res.status(404).json({ message: 'Room not found' });
        }

        const auth = await ensureOwnerOrAdmin(req, res, room.userId);
        if (!auth.ok) return; // response already sent
        await ensureCalendarIdentity(room);

        // Parse & validate recipients (single string, comma/newline list, or array).
        const parsed = emailUtils.parseRecipients(recipients);
        if (parsed.length === 0) {
            return res.status(400).json({ message: 'At least one recipient is required' });
        }
        const classified = emailUtils.validateEmailList(parsed, { max: MAX_RECIPIENTS });

        if (classified.valid.length === 0) {
            return res.status(400).json({
                message: 'No valid recipients',
                invalid: classified.invalid,
                blocked: classified.blocked,
                duplicates: classified.duplicates,
            });
        }
        if (classified.exceededMax) {
            return res.status(400).json({
                message: `Too many recipients (max ${MAX_RECIPIENTS} per request)`,
                valid: classified.valid.length,
                max: MAX_RECIPIENTS,
            });
        }

        // Enforce per-user daily cap by counting today's invitations.
        const startOfDay = new Date();
        startOfDay.setHours(0, 0, 0, 0);
        const sentToday = await EmailInvitation.countDocuments({
            userId: auth.authUserId,
            createdAt: { $gte: startOfDay },
        });
        if (sentToday + classified.valid.length > DAILY_CAP) {
            return res.status(429).json({
                message: `Daily invitation cap reached (${DAILY_CAP})`,
                sentToday,
                attempted: classified.valid.length,
                cap: DAILY_CAP,
            });
        }

        const roomUrl = buildRoomUrl(room);
        if (!roomUrl) {
            return res.status(400).json({ message: `Unsupported room type: ${room.type}` });
        }

        const safeSubject = (
            (typeof subject === 'string' && subject.trim()) ||
            `Please join our MiroTalk ${room.type} Video Chat Meeting`
        ).slice(0, 200);
        const safeMessage = typeof message === 'string' ? message.slice(0, 2000) : undefined;
        const inviterName = req.user?.username || req.user?.email;
        const scheduleTimezone = normalizeTimezone(room.timezone || 'UTC');
        if (!scheduleTimezone) {
            return res.status(400).json({ message: 'Room has an invalid timezone' });
        }
        const startAt = room.startAt || zonedDateTimeToUtc(room.date, room.time, scheduleTimezone);

        const jobs = classified.valid.map((to) => ({
            userId: auth.authUserId,
            roomId: String(room._id),
            roomType: room.type,
            room: room.room,
            roomUrl,
            date: room.date,
            time: room.time,
            timezone: scheduleTimezone,
            startAt,
            calendarUid: room.calendarUid,
            calendarSequence: room.calendarSequence,
            duration: room.duration || undefined,
            subject: safeSubject,
            message: safeMessage,
            inviterName,
            recipient: to,
        }));

        const queued = await emailQueue.enqueue(jobs);
        log.info('Room invitations queued', {
            userId: auth.authUserId,
            roomId: String(room._id),
            queued,
            invalid: classified.invalid.length,
            blocked: classified.blocked.length,
            duplicates: classified.duplicates,
        });

        return res.status(200).json({
            message: `${queued} invitation${queued === 1 ? '' : 's'} queued`,
            queued,
            invalid: classified.invalid,
            blocked: classified.blocked,
            duplicates: classified.duplicates,
        });
    } catch (error) {
        log.error('Room invitation error', error);
        return res.status(400).json({ message: error.message });
    }
}

/**
 * Enable or disable the weekly recurring invitation for a room.
 * Body: { enabled: boolean, recipients?, subject?, message? }
 * When enabling, recipients are required and validated; when disabling, future
 * sends stop immediately on the next scheduler tick (the timer flag is the gate).
 */
async function setRoomRecurring(req, res) {
    try {
        if (!config.EMAIL_INVITATION || !config.EMAIL_INVITATION.serverSide) {
            return res.status(403).json({ message: 'Server-side email invitations are disabled' });
        }
        if (!config.EMAIL_INVITATION.recurring) {
            return res.status(403).json({ message: 'Recurring invitations are disabled' });
        }

        // In SaaS mode the shared demo account cannot dispatch real emails
        // (spam/abuse prevention); recurring invitations are reserved for
        // subscribed plans and admin accounts.
        if (config.SAAS && config.SAAS.enabled && isDemoUser(req.user)) {
            return res.status(403).json({
                code: 'SUBSCRIPTION_REQUIRED',
                message: 'Recurring invitations are available on a paid plan',
            });
        }

        const { id } = req.params;
        const { enabled, recipients, subject, message } = req.body || {};

        const room = await Room.findById(id);
        if (!room) return res.status(404).json({ message: 'Room not found' });

        const auth = await ensureOwnerOrAdmin(req, res, room.userId);
        if (!auth.ok) return;

        if (enabled === false) {
            room.recurring = {
                ...(room.recurring ? room.recurring.toObject() : {}),
                enabled: false,
                // Preserve recipients/subject/message so re-enabling reuses prior config.
            };
            await room.save();
            log.info('Recurring invitation disabled', {
                roomId: String(room._id),
                userId: auth.authUserId,
            });
            return res.status(200).json({ message: 'Recurring invitation disabled', recurring: room.recurring });
        }

        if (enabled !== true) {
            return res.status(400).json({ message: '`enabled` must be a boolean' });
        }

        if (!room.date || !room.time) {
            return res.status(400).json({
                message: 'Room must have a date and time before enabling recurring invitations',
            });
        }

        const scheduleTimezone = normalizeTimezone(room.timezone || 'UTC');
        if (!scheduleTimezone) {
            return res.status(400).json({ message: 'Room has an invalid timezone' });
        }
        const startAt = zonedDateTimeToUtc(room.date, room.time, scheduleTimezone);
        if (!startAt) {
            return res.status(400).json({ message: 'Room has an invalid meeting date, time, or timezone' });
        }
        room.timezone = scheduleTimezone;
        room.startAt = startAt;

        const parsed = emailUtils.parseRecipients(recipients);
        if (parsed.length === 0) {
            return res.status(400).json({ message: 'At least one recipient is required' });
        }
        const classified = emailUtils.validateEmailList(parsed, { max: MAX_RECIPIENTS });
        if (classified.valid.length === 0) {
            return res.status(400).json({
                message: 'No valid recipients',
                invalid: classified.invalid,
                blocked: classified.blocked,
                duplicates: classified.duplicates,
            });
        }
        if (classified.exceededMax) {
            return res.status(400).json({
                message: `Too many recipients (max ${MAX_RECIPIENTS})`,
                valid: classified.valid.length,
                max: MAX_RECIPIENTS,
            });
        }

        const safeSubject = (
            (typeof subject === 'string' && subject.trim()) ||
            `Please join our MiroTalk ${room.type} Video Chat Meeting`
        ).slice(0, 200);
        const safeMessage = typeof message === 'string' ? message.slice(0, 2000) : undefined;
        const inviterName = req.user?.username || req.user?.email;

        room.recurring = {
            enabled: true,
            recipients: classified.valid,
            subject: safeSubject,
            message: safeMessage,
            inviterName,
            enabledAt: new Date(),
            // Reset lastSentAt so the next eligible occurrence (>= enabledAt) fires.
            lastSentAt: null,
            lastError: null,
        };
        await room.save();

        log.info('Recurring invitation enabled', {
            roomId: String(room._id),
            userId: auth.authUserId,
            recipients: classified.valid.length,
            invalid: classified.invalid.length,
            blocked: classified.blocked.length,
            duplicates: classified.duplicates,
        });

        return res.status(200).json({
            message: 'Recurring invitation enabled',
            recurring: room.recurring,
            invalid: classified.invalid,
            blocked: classified.blocked,
            duplicates: classified.duplicates,
        });
    } catch (error) {
        log.error('Set recurring invitation error', error);
        return res.status(400).json({ message: error.message });
    }
}

async function setRoomReminder(req, res) {
    try {
        if (!config.EMAIL_INVITATION || !config.EMAIL_INVITATION.serverSide) {
            return res.status(403).json({ message: 'Server-side email invitations are disabled' });
        }
        if (!config.EMAIL_INVITATION.reminders) {
            return res.status(403).json({ message: 'Email reminders are disabled' });
        }
        if (config.SAAS && config.SAAS.enabled && isDemoUser(req.user)) {
            return res.status(403).json({
                code: 'SUBSCRIPTION_REQUIRED',
                message: 'Email reminders are available on a paid plan',
            });
        }

        const room = await Room.findById(req.params.id);
        if (!room) return res.status(404).json({ message: 'Room not found' });

        const auth = await ensureOwnerOrAdmin(req, res, room.userId);
        if (!auth.ok) return;

        const { enabled, offsetMinutes, timezoneOffset, timezone, recipients, subject, message } = req.body || {};
        if (enabled === false) {
            room.reminder = {
                ...(room.reminder ? room.reminder.toObject() : {}),
                enabled: false,
                status: 'canceled',
            };
            await room.save();
            return res.status(200).json({ message: 'Room reminder disabled', reminder: room.reminder });
        }
        if (enabled !== true) {
            return res.status(400).json({ message: '`enabled` must be a boolean' });
        }

        const normalizedOffset = Number(offsetMinutes);
        if (!Number.isInteger(normalizedOffset) || normalizedOffset < 1 || normalizedOffset > 10080) {
            return res.status(400).json({ message: 'Reminder must be between 1 minute and 7 days' });
        }
        const scheduleTimezone = normalizeTimezone(room.timezone || timezone || 'UTC');
        if (!scheduleTimezone) {
            return res.status(400).json({ message: 'Room has an invalid timezone' });
        }
        const startAt = zonedDateTimeToUtc(room.date, room.time, scheduleTimezone);
        const normalizedTimezoneOffset = Number.isFinite(Number(timezoneOffset)) ? Number(timezoneOffset) : 0;
        const scheduledFor = computeReminderAt(room.date, room.time, normalizedOffset, scheduleTimezone);
        if (!scheduledFor) {
            return res.status(400).json({ message: 'Select a valid reminder time for a scheduled room' });
        }
        if (scheduledFor.getTime() <= Date.now()) {
            return res.status(400).json({ message: 'The selected reminder time has already passed' });
        }

        const parsed = emailUtils.parseRecipients(recipients);
        const classified = emailUtils.validateEmailList(parsed, { max: MAX_RECIPIENTS });
        if (classified.valid.length === 0) {
            return res.status(400).json({
                message: 'At least one valid recipient is required',
                invalid: classified.invalid,
                blocked: classified.blocked,
            });
        }
        if (classified.exceededMax) {
            return res.status(400).json({ message: `Too many recipients (max ${MAX_RECIPIENTS})` });
        }

        room.reminder = {
            enabled: true,
            offsetMinutes: normalizedOffset,
            timezoneOffset: normalizedTimezoneOffset,
            timezone: scheduleTimezone,
            deliveryId: crypto.randomUUID(),
            status: 'scheduled',
            attempts: 0,
            recipients: classified.valid,
            subject: (
                (typeof subject === 'string' && subject.trim()) ||
                `Reminder: MiroTalk ${room.type} meeting starts soon`
            ).slice(0, 200),
            message: typeof message === 'string' ? message.slice(0, 2000) : undefined,
            inviterName: req.user?.username || req.user?.email,
            scheduledFor,
            queuedAt: null,
            sentAt: null,
            lastError: null,
        };
        room.timezone = scheduleTimezone;
        room.startAt = startAt;
        await room.save();

        log.info('Room reminder enabled', {
            roomId: String(room._id),
            userId: auth.authUserId,
            scheduledFor,
            recipients: classified.valid.length,
        });
        return res.status(200).json({
            message: 'Room reminder scheduled',
            reminder: room.reminder,
            invalid: classified.invalid,
            blocked: classified.blocked,
            duplicates: classified.duplicates,
        });
    } catch (error) {
        log.error('Set room reminder error', error);
        return res.status(400).json({ message: error.message });
    }
}

module.exports = {
    sendRoomInvitation,
    setRoomRecurring,
    setRoomReminder,
    getRoomInvitationHistory,
    setRoomAttendeeStatus,
    summarizeInvitationHistory,
};
