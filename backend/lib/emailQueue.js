'use strict';

const { setTimeout: sleep } = require('timers/promises');
const EmailInvitation = require('../models/emailInvitation');
const Room = require('../models/room');
const { sendRoomInvitationEmail } = require('./nodemailer');
const logs = require('../common/logs');

const log = new logs('EmailQueue');

const SERVER_SIDE = process.env.EMAIL_INVITATION_SERVER_SIDE === 'true';
const CONCURRENCY = Math.max(1, Number(process.env.EMAIL_INVITATION_QUEUE_CONCURRENCY) || 3);
const POLL_MS = Math.max(500, Number(process.env.EMAIL_INVITATION_QUEUE_POLL_MS) || 5000);
const RETRY_MAX = Math.max(0, Number(process.env.EMAIL_INVITATION_RETRY_MAX) || 5);
const RETRY_BACKOFF_MS = Math.max(1000, Number(process.env.EMAIL_INVITATION_RETRY_BACKOFF_MS) || 30000);

let timer = null;
let running = false;
let stopped = false;

/**
 * Persist a batch of invitation jobs. Each job becomes a pending document
 * the worker will pick up on its next tick.
 *
 * @param {Array<object>} jobs - Each must include the fields required by the EmailInvitation model.
 * @returns {Promise<number>} number of jobs inserted
 */
async function enqueue(jobs) {
    if (!Array.isArray(jobs) || jobs.length === 0) return 0;
    const docs = await EmailInvitation.insertMany(
        jobs.map((j) => ({ ...j, status: 'pending', nextAttemptAt: new Date() })),
        { ordered: false }
    );
    log.debug('Enqueued invitation jobs', { count: docs.length });
    return docs.length;
}

/**
 * Atomically claim one due pending job by flipping it to `sending`.
 * Returns the claimed document or null if none is ready.
 */
async function claimNextJob() {
    return EmailInvitation.findOneAndUpdate(
        { status: 'pending', nextAttemptAt: { $lte: new Date() } },
        { $set: { status: 'sending' }, $inc: { attempts: 1 } },
        { sort: { nextAttemptAt: 1, createdAt: 1 }, returnDocument: 'after' }
    );
}

function summarizeReminderJobs(jobs) {
    const attempts = jobs.reduce((total, job) => total + (Number(job.attempts) || 0), 0);
    const active = jobs.filter((job) => job.status === 'pending' || job.status === 'sending');
    const failed = jobs.filter((job) => job.status === 'dead');
    const sent = jobs.filter((job) => job.status === 'sent');
    const superseded = jobs.filter((job) => job.status === 'superseded');
    const latestError = [...jobs].reverse().find((job) => job.lastError)?.lastError;

    if (active.length > 0) {
        const retrying = active.some((job) => (Number(job.attempts) || 0) > 0 && job.lastError);
        return { status: retrying ? 'retrying' : 'queued', attempts, lastError: latestError };
    }
    if (failed.length > 0) return { status: 'failed', attempts, lastError: latestError };
    if (sent.length === jobs.length && sent.length > 0) {
        const sentAt = sent.reduce((latest, job) => {
            const value = job.sentAt ? new Date(job.sentAt) : null;
            return value && (!latest || value > latest) ? value : latest;
        }, null);
        return { status: 'sent', attempts, sentAt, lastError: null };
    }
    if (superseded.length === jobs.length && superseded.length > 0) {
        return { status: 'canceled', attempts, lastError: null };
    }
    return { status: 'queued', attempts, lastError: latestError };
}

async function syncReminderStatus(job) {
    if (job.kind !== 'reminder' || !job.deliveryId) return;
    const jobs = await EmailInvitation.find({ kind: 'reminder', deliveryId: job.deliveryId })
        .select('status attempts lastError sentAt')
        .lean();
    if (jobs.length === 0) return;
    const summary = summarizeReminderJobs(jobs);
    const update = {
        'reminder.status': summary.status,
        'reminder.attempts': summary.attempts,
        'reminder.lastError': summary.lastError || null,
    };
    if (summary.sentAt) update['reminder.sentAt'] = summary.sentAt;
    await Room.updateOne({ _id: job.roomId, 'reminder.deliveryId': job.deliveryId }, { $set: update });
}

async function processJob(job) {
    try {
        if (job.calendarUid) {
            const newerJob = await EmailInvitation.exists({
                roomId: job.roomId,
                recipient: job.recipient,
                calendarUid: job.calendarUid,
                calendarSequence: { $gt: job.calendarSequence || 0 },
            });
            if (newerJob) {
                job.status = 'superseded';
                job.lastError = undefined;
                await job.save();
                await syncReminderStatus(job);
                return;
            }
        }
        const info = await sendRoomInvitationEmail({
            kind: job.kind,
            source: job.source,
            title: job.title,
            to: job.recipient,
            subject: job.subject,
            roomUrl: job.roomUrl,
            roomType: job.roomType,
            room: job.room,
            date: job.date,
            time: job.time,
            timezone: job.timezone,
            startAt: job.startAt,
            calendarUid: job.calendarUid,
            calendarSequence: job.calendarSequence,
            durationMin: job.duration,
            inviterName: job.inviterName,
            message: job.message,
        });
        job.status = 'sent';
        job.sentAt = new Date();
        job.lastError = undefined;
        await job.save();
        if (job.kind !== 'cancellation' && job.calendarUid) {
            await Room.updateOne(
                { _id: job.roomId, calendarUid: job.calendarUid },
                { $addToSet: { calendarRecipients: job.recipient } }
            );
        }
        await syncReminderStatus(job);
        log.info(`${job.kind} email sent`, {
            to: job.recipient,
            room: job.room,
            messageId: info?.messageId,
        });
    } catch (err) {
        const reachedMax = job.attempts >= RETRY_MAX;
        job.status = reachedMax ? 'dead' : 'pending';
        job.lastError = String(err && err.message ? err.message : err);
        if (!reachedMax) {
            // Exponential backoff: base * 2^(attempts-1)
            const delay = RETRY_BACKOFF_MS * Math.pow(2, Math.max(0, job.attempts - 1));
            job.nextAttemptAt = new Date(Date.now() + delay);
        }
        await job.save();
        await syncReminderStatus(job);
        const level = reachedMax ? 'error' : 'warn';
        log[level]('Invitation send failed', {
            to: job.recipient,
            attempts: job.attempts,
            status: job.status,
            error: job.lastError,
            nextAttemptAt: job.nextAttemptAt,
        });
    }
}

async function tick() {
    if (running || stopped) return;
    running = true;
    try {
        // Dispatch up to CONCURRENCY claimed jobs in parallel for this tick.
        const claimed = [];
        for (let i = 0; i < CONCURRENCY; i++) {
            const job = await claimNextJob();
            if (!job) break;
            claimed.push(job);
        }
        if (claimed.length === 0) return;
        await Promise.all(claimed.map(processJob));
    } catch (err) {
        log.error('Worker tick error', { error: err && err.message });
    } finally {
        running = false;
    }
}

/**
 * On startup, requeue any jobs left in `sending` from a previous process
 * that crashed mid-flight so they're retried instead of stuck forever.
 */
async function recoverInflight() {
    try {
        const inflightReminders = await EmailInvitation.find({ status: 'sending', kind: 'reminder' })
            .select('roomId deliveryId')
            .lean();
        const res = await EmailInvitation.updateMany(
            { status: 'sending' },
            { $set: { status: 'pending', nextAttemptAt: new Date() } }
        );
        for (const reminder of inflightReminders) {
            await Room.updateOne(
                { _id: reminder.roomId, 'reminder.deliveryId': reminder.deliveryId },
                { $set: { 'reminder.status': 'retrying', 'reminder.lastError': 'Delivery interrupted; retrying' } }
            );
        }
        if (res.modifiedCount > 0) {
            log.warn('Recovered in-flight invitation jobs', { count: res.modifiedCount });
        }
    } catch (err) {
        log.error('Failed to recover in-flight jobs', { error: err && err.message });
    }
}

function start() {
    if (!SERVER_SIDE) {
        log.debug('Email invitation queue disabled (EMAIL_INVITATION_SERVER_SIDE=false)');
        return;
    }
    if (timer) return;
    stopped = false;
    log.info('Email invitation queue starting', {
        concurrency: CONCURRENCY,
        pollMs: POLL_MS,
        retryMax: RETRY_MAX,
        retryBackoffMs: RETRY_BACKOFF_MS,
    });
    recoverInflight().finally(() => {
        if (stopped) return;
        timer = setInterval(() => {
            tick().catch((err) => log.error('Unhandled tick error', { error: err && err.message }));
        }, POLL_MS);
        if (timer.unref) timer.unref();
    });
}

async function stop() {
    stopped = true;
    if (timer) {
        clearInterval(timer);
        timer = null;
    }
    // Let the current run finish, so its work is not lost or repeated after a restart.
    while (running) await sleep(50);
}

module.exports = { enqueue, start, stop, summarizeReminderJobs };
