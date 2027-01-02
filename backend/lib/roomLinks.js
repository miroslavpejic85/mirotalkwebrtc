'use strict';

const Booking = require('../models/booking');
const Event = require('../models/event');
const EventRegistration = require('../models/eventRegistration');
const calendarSync = require('./calendarSync');
const webhooks = require('./webhooks');
const logs = require('../common/logs');

const log = new logs('Room-links');

const SCHEDULE_FIELDS = ['date', 'time', 'timezone', 'duration'];

// Rooms created by a guest booking or an event. The booking or event owns these fields,
// so changing them on the room alone would leave the two out of sync.
const ROOM_LOCKS = {
    booking: {
        fields: SCHEDULE_FIELDS,
        message: 'A guest booked this room, so its date, time and duration cannot be changed here.',
    },
    event: {
        fields: ['type', 'tag', ...SCHEDULE_FIELDS],
        message: 'This room belongs to an event. Change its title, type, date, time and duration in Events.',
    },
};

const byRoomId = (items) => new Map(items.map((item) => [String(item.roomId), item]));

async function addLinksToRooms(rooms) {
    if (!rooms.length) return [];
    const roomId = { $in: rooms.map((room) => room._id) };
    const [bookings, events] = await Promise.all([
        Booking.find({ roomId, status: 'confirmed' }).select('roomId guestName endAt').lean().then(byRoomId),
        Event.find({ roomId }).select('roomId published').lean().then(byRoomId),
    ]);
    return rooms.map((room) => {
        const booking = bookings.get(String(room._id));
        const event = events.get(String(room._id));
        return {
            ...room.toJSON(),
            booking: booking ? { id: String(booking._id), guestName: booking.guestName, endAt: booking.endAt } : null,
            event: event ? { id: String(event._id), published: event.published } : null,
        };
    });
}

async function getRoomLock(room) {
    if (await Booking.exists({ roomId: room._id, status: 'confirmed' })) return ROOM_LOCKS.booking;
    if (await Event.exists({ roomId: room._id })) return ROOM_LOCKS.event;
    return null;
}

// Call before deleting a room: cancels its upcoming booking (finished ones stay as history) and
// deletes its event, whose public page cannot work without the room.
async function releaseRoomLinks(room) {
    const event = await Event.findOneAndDelete({ roomId: room._id });
    if (event) await EventRegistration.deleteMany({ eventId: event._id });
    const booking = await Booking.findOneAndUpdate(
        { roomId: room._id, status: 'confirmed', endAt: { $gt: new Date() } },
        { $set: { status: 'canceled', canceledAt: new Date() }, $unset: { occupiedStarts: 1 } },
        { returnDocument: 'after' }
    );
    if (!booking) return;
    calendarSync
        .removeBookingFromCalendars(booking)
        .catch((error) => log.warn('Calendar sync for canceled booking failed', error.message));
    await webhooks.emit(booking.userId, 'booking.canceled', webhooks.bookingData(booking, { canceledBy: 'host' }));
}

module.exports = { addLinksToRooms, getRoomLock, releaseRoomLinks };
