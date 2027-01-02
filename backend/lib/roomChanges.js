'use strict';

const Room = require('../models/room');
const { computeReminderAt } = require('./roomReminders');
const {
    hasCalendarChanges,
    ensureCalendarIdentity,
    getCalendarAudience,
    queueCalendarLifecycle,
} = require('./calendarLifecycle');
const { exceedsDailyCap } = require('./invitationLimits');
const logs = require('../common/logs');

const log = new logs('Room-changes');

// Saves room fields, moves its reminder and sends invited attendees the new calendar details.
// Returns { error } without saving when the attendees cannot be notified today.
// notice: optional { title, subject } for the emails, instead of the room name.
async function updateRoomAndNotify(current, changes, notice = {}) {
    const updatedData = { ...changes };
    if (
        current.reminder &&
        current.reminder.enabled &&
        (updatedData.date !== undefined || updatedData.time !== undefined || updatedData.timezone !== undefined)
    ) {
        const reminderAt = computeReminderAt(
            updatedData.date || current.date,
            updatedData.time || current.time,
            current.reminder.offsetMinutes,
            updatedData.timezone || current.timezone || 'UTC'
        );
        updatedData['reminder.scheduledFor'] = reminderAt;
        updatedData['reminder.enabled'] = !!(reminderAt && reminderAt.getTime() > Date.now());
        updatedData['reminder.timezone'] = updatedData.timezone || current.timezone || 'UTC';
        updatedData['reminder.status'] = updatedData['reminder.enabled'] ? 'scheduled' : 'canceled';
    }
    const calendarChanged = hasCalendarChanges(current, updatedData);
    if (calendarChanged) {
        await ensureCalendarIdentity(current);
        const { recipients } = await getCalendarAudience(current, true);
        if (recipients.length > 0) {
            const { exceeded, cap } = await exceedsDailyCap(current.userId, recipients.length);
            if (exceeded) {
                return {
                    error: `Daily invitation cap reached (${cap}): attendees cannot be notified of this change today`,
                };
            }
        }
    }
    const update = { $set: updatedData };
    if (calendarChanged) update.$inc = { calendarSequence: 1 };
    const room = await Room.findByIdAndUpdate(current._id, update, { returnDocument: 'after' });
    let queued = 0;
    if (calendarChanged) {
        queued = await queueCalendarLifecycle(room, 'update', undefined, notice.subject, { title: notice.title });
        log.info('Calendar updates queued', {
            roomId: String(room._id),
            sequence: room.calendarSequence,
            queued,
        });
    }
    return { room, calendarChanged, queued };
}

// Deletes a room and sends invited attendees a cancellation.
async function deleteRoomAndNotify(room, notice = {}) {
    await ensureCalendarIdentity(room);
    const cancellation = await Room.findByIdAndUpdate(
        room._id,
        { $inc: { calendarSequence: 1 } },
        { returnDocument: 'after' }
    );
    const queued = await queueCalendarLifecycle(cancellation, 'cancellation', undefined, notice.subject, {
        title: notice.title,
    });
    const deleted = await Room.findByIdAndDelete(room._id);
    log.info('Calendar cancellations queued', {
        roomId: String(room._id),
        sequence: cancellation.calendarSequence,
        queued,
    });
    return deleted;
}

module.exports = { updateRoomAndNotify, deleteRoomAndNotify };
