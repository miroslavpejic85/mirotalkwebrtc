'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

process.env.JWT_KEY = process.env.JWT_KEY || 'booking-reminder-test';
process.env.SERVER_URL = 'https://cloud.example.com';

const LIB_PATH = path.resolve(__dirname, '../backend/lib/bookingReminders.js');
const MODULES = {
    booking: path.resolve(__dirname, '../backend/models/booking.js'),
    profile: path.resolve(__dirname, '../backend/models/bookingProfile.js'),
    eventType: path.resolve(__dirname, '../backend/models/eventType.js'),
    room: path.resolve(__dirname, '../backend/models/room.js'),
    user: path.resolve(__dirname, '../backend/models/users.js'),
    emailQueue: path.resolve(__dirname, '../backend/lib/emailQueue.js'),
    config: path.resolve(__dirname, '../backend/config.js'),
    saas: path.resolve(__dirname, '../backend/middleware/saas.js'),
};
const HOUR = 3600000;

function chain(value) {
    return { select: () => chain(value), lean: async () => value };
}

function load(bookings, { ownerEntitled = true } = {}) {
    const queued = [];
    const Booking = {
        find: () => chain(bookings),
        // Applies the arrayFilters claim like MongoDB would.
        async updateOne(filter, update, options) {
            const booking = bookings.find((item) => item._id === filter._id);
            if (!booking || (filter.status && booking.status !== filter.status)) return { modifiedCount: 0 };
            const [match] = options.arrayFilters;
            const reminder = booking.reminders.find(
                (item) =>
                    item.status === match['item.status'] &&
                    item.scheduledFor.getTime() === match['item.scheduledFor'].getTime() &&
                    (match['item.offsetMinutes'] === undefined || item.offsetMinutes === match['item.offsetMinutes'])
            );
            if (!reminder) return { modifiedCount: 0 };
            reminder.status = Object.values(update.$set)[0];
            return { modifiedCount: 1 };
        },
    };
    const room = {
        _id: 'room_1',
        room: 'booking-abc',
        type: 'P2P',
        date: '2026-12-14',
        time: '10:00',
        timezone: 'Europe/Rome',
        duration: 30,
        calendarUid: 'uid-1',
        calendarSequence: 0,
    };
    const replacements = {
        booking: Booking,
        profile: { findById: () => chain({ displayName: 'Miroslav' }) },
        eventType: { findById: () => chain({ title: 'Product demo' }) },
        room: { findById: () => ({ lean: async () => room }) },
        user: { findById: () => chain({ email: 'host@example.com' }) },
        emailQueue: {
            enqueue: async (jobs) => {
                queued.push(...jobs);
                return jobs.length;
            },
        },
        saas: { isOwnerEntitled: async () => ownerEntitled },
        config: { MiroTalk: { P2P: { Join: 'https://p2p.example/join/' } } },
    };
    const previous = {};
    for (const [key, modulePath] of Object.entries(MODULES)) {
        previous[key] = require.cache[modulePath];
        require.cache[modulePath] = { id: modulePath, filename: modulePath, loaded: true, exports: replacements[key] };
    }
    delete require.cache[LIB_PATH];
    return {
        lib: require(LIB_PATH),
        queued,
        cleanup() {
            delete require.cache[LIB_PATH];
            for (const [key, modulePath] of Object.entries(MODULES)) {
                if (previous[key]) require.cache[modulePath] = previous[key];
                else delete require.cache[modulePath];
            }
        },
    };
}

test('reminder schedule skips times that are already too close', (t) => {
    const harness = load([]);
    t.after(harness.cleanup);
    const now = new Date('2026-12-13T10:00:00Z');

    const tomorrow = harness.lib.buildReminders([1440, 60], new Date('2026-12-14T10:00:00Z'), now);
    const inTwoHours = harness.lib.buildReminders([1440, 60], new Date('2026-12-13T12:00:00Z'), now);
    const inThirtyMinutes = harness.lib.buildReminders([1440, 60], new Date('2026-12-13T10:30:00Z'), now);

    // Booked exactly 24 h ahead: the 24 h reminder would fire right now, so only the 1 h one is kept.
    assert.deepEqual(
        tomorrow.map((item) => [item.offsetMinutes, item.scheduledFor.toISOString()]),
        [[60, '2026-12-14T09:00:00.000Z']]
    );
    assert.deepEqual(
        inTwoHours.map((item) => item.offsetMinutes),
        [60]
    );
    assert.deepEqual(inThirtyMinutes, []);
    assert.deepEqual(harness.lib.normalizeReminderOffsets([60, 1440, 60]), [1440, 60]);
    assert.equal(harness.lib.normalizeReminderOffsets([7]), null);
    assert.equal(harness.lib.normalizeReminderOffsets([15, 30, 60, 120]), null);
});

test('a due reminder emails guest (with the manage link) and host exactly once', async (t) => {
    const now = new Date('2026-12-14T09:00:00Z');
    const bookings = [];
    const harness = load(bookings);
    t.after(harness.cleanup);
    bookings.push({
        _id: 'booking_1',
        userId: 'host_1',
        profileId: 'profile_1',
        eventTypeId: 'type_1',
        roomId: 'room_1',
        status: 'confirmed',
        guestName: 'Ada Guest',
        guestEmail: 'ada@example.com',
        startAt: new Date('2026-12-14T10:00:00Z'),
        timezone: 'Europe/Rome',
        manageToken: harness.lib.encryptManageToken('secret-token'),
        reminders: [
            { offsetMinutes: 1440, scheduledFor: new Date('2026-12-13T10:00:00Z'), status: 'queued' },
            { offsetMinutes: 60, scheduledFor: new Date('2026-12-14T09:00:00Z'), status: 'pending' },
        ],
    });

    assert.equal(await harness.lib.tick(now), 2);
    assert.equal(await harness.lib.tick(now), 0);

    const [guest, host] = harness.queued;
    assert.equal(guest.kind, 'reminder');
    assert.equal(guest.recipient, 'ada@example.com');
    assert.match(guest.subject, /^Reminder: Product demo with Miroslav in 1 hour - /);
    assert.equal(
        guest.message,
        'Need to change it? Reschedule or cancel: https://cloud.example.com/book/cancel/secret-token'
    );
    assert.equal(guest.roomUrl, 'https://p2p.example/join/booking-abc');
    assert.equal(host.recipient, 'host@example.com');
    assert.match(host.subject, /^Reminder: Product demo with Ada Guest in 1 hour/);
    assert.equal(bookings[0].reminders[1].status, 'queued');
});

test('reminders of a deactivated or expired host are skipped, not sent', async (t) => {
    const bookings = [
        {
            _id: 'booking_3',
            userId: 'host_1',
            roomId: 'room_1',
            status: 'confirmed',
            guestEmail: 'bob@example.com',
            startAt: new Date('2026-12-14T10:00:00Z'),
            reminders: [{ offsetMinutes: 60, scheduledFor: new Date('2026-12-14T09:00:00Z'), status: 'pending' }],
        },
    ];
    const harness = load(bookings, { ownerEntitled: false });
    t.after(harness.cleanup);

    assert.equal(await harness.lib.tick(new Date('2026-12-14T09:00:00Z')), 0);
    assert.equal(harness.queued.length, 0);
    assert.equal(bookings[0].reminders[0].status, 'skipped');
});

test('reminders of a meeting that already started are skipped, not sent', async (t) => {
    const bookings = [
        {
            _id: 'booking_2',
            userId: 'host_1',
            roomId: 'room_1',
            status: 'confirmed',
            guestEmail: 'bob@example.com',
            startAt: new Date('2026-12-14T10:00:00Z'),
            reminders: [{ offsetMinutes: 60, scheduledFor: new Date('2026-12-14T09:00:00Z'), status: 'pending' }],
        },
    ];
    const harness = load(bookings);
    t.after(harness.cleanup);

    assert.equal(await harness.lib.tick(new Date('2026-12-14T11:00:00Z')), 0);
    assert.equal(harness.queued.length, 0);
    assert.equal(bookings[0].reminders[0].status, 'skipped');
});
