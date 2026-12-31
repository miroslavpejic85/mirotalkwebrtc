'use strict';

const Booking = require('../models/booking');
const calendarSync = require('./calendarSync');
const logs = require('../common/logs');

const log = new logs('Room-bookings');

// Confirmed guest bookings of the given rooms, keyed by room id.
async function findRoomBookings(rooms) {
    if (!rooms.length) return new Map();
    const bookings = await Booking.find({ roomId: { $in: rooms.map((room) => room._id) }, status: 'confirmed' })
        .select('roomId guestName endAt')
        .lean();
    return new Map(bookings.map((booking) => [String(booking.roomId), booking]));
}

async function addBookingsToRooms(rooms) {
    const bookings = await findRoomBookings(rooms);
    return rooms.map((room) => {
        const booking = bookings.get(String(room._id));
        return {
            ...room.toJSON(),
            booking: booking ? { id: String(booking._id), guestName: booking.guestName, endAt: booking.endAt } : null,
        };
    });
}

// Frees the booked time when its room is deleted. Meetings that already ended stay confirmed as history.
async function cancelRoomBooking(room) {
    const booking = await Booking.findOneAndUpdate(
        { roomId: room._id, status: 'confirmed', endAt: { $gt: new Date() } },
        { $set: { status: 'canceled', canceledAt: new Date() }, $unset: { occupiedStarts: 1 } },
        { returnDocument: 'after' }
    );
    if (!booking) return;
    calendarSync
        .removeBookingFromCalendars(booking)
        .catch((error) => log.warn('Calendar sync for canceled booking failed', error.message));
}

module.exports = { findRoomBookings, addBookingsToRooms, cancelRoomBooking };
