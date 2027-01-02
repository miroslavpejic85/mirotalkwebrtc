'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const crypto = require('node:crypto');

const CONTROLLER_PATH = path.resolve(__dirname, '../backend/controllers/bookings.js');
const MODULES = {
    booking: path.resolve(__dirname, '../backend/models/booking.js'),
    profile: path.resolve(__dirname, '../backend/models/bookingProfile.js'),
    eventType: path.resolve(__dirname, '../backend/models/eventType.js'),
    room: path.resolve(__dirname, '../backend/models/room.js'),
    user: path.resolve(__dirname, '../backend/models/users.js'),
    emailInvitation: path.resolve(__dirname, '../backend/models/emailInvitation.js'),
    emailQueue: path.resolve(__dirname, '../backend/lib/emailQueue.js'),
    lifecycle: path.resolve(__dirname, '../backend/lib/calendarLifecycle.js'),
    calendarSync: path.resolve(__dirname, '../backend/lib/calendarSync.js'),
    webhooks: path.resolve(__dirname, '../backend/lib/webhooks.js'),
    config: path.resolve(__dirname, '../backend/config.js'),
    saas: path.resolve(__dirname, '../backend/middleware/saas.js'),
};

const TOKEN = 'guest-token';
const HOUR = 3600000;
// Monday 09:00 Europe/Rome, far enough ahead for the minimum notice.
const DAY = new Date(Date.now() + 7 * 24 * HOUR);
DAY.setUTCHours(8, 0, 0, 0);
while (DAY.getUTCDay() !== 1) DAY.setUTCDate(DAY.getUTCDate() + 1);
const at = (hoursAfterNine) => new Date(DAY.getTime() + hoursAfterNine * HOUR);

function chain(value) {
    return { select: () => chain(value), lean: async () => value, then: (resolve) => resolve(value) };
}

function load({ booking: bookingOverrides = {}, otherBookings = [], calendarBusy = [], eventType = {} } = {}) {
    const profile = {
        _id: 'profile_1',
        userId: 'host_1',
        enabled: true,
        slug: 'host',
        displayName: 'Host',
        title: 'Intro call',
        timezone: 'Europe/Rome',
        durationMinutes: 30,
        bufferBeforeMinutes: 0,
        bufferAfterMinutes: 0,
        minimumNoticeMinutes: 0,
        bookingWindowDays: 60,
        weeklyHours: [{ dayOfWeek: 1, intervals: [{ start: '09:00', end: '17:00' }] }],
        dateOverrides: [],
    };
    // The host profile keeps the shared settings; the meeting type has its own title and rules.
    const type = {
        _id: 'type_1',
        profileId: 'profile_1',
        slug: 'intro',
        title: 'Intro call',
        enabled: true,
        roomType: 'P2P',
        durationMinutes: 30,
        bufferBeforeMinutes: 0,
        bufferAfterMinutes: 0,
        minimumNoticeMinutes: 0,
        bookingWindowDays: 60,
        ...eventType,
    };
    profile.title = 'Old profile title';
    const booking = {
        _id: 'booking_1',
        profileId: 'profile_1',
        eventTypeId: 'type_1',
        userId: 'host_1',
        roomId: 'room_1',
        guestName: 'Ada Guest',
        guestEmail: 'ada@example.com',
        status: 'confirmed',
        startAt: at(1),
        endAt: new Date(at(1).getTime() + 30 * 60000),
        timezone: 'Europe/Rome',
        rescheduleCount: 0,
        externalEvents: [],
        cancelTokenHash: crypto.createHash('sha256').update(TOKEN).digest('hex'),
        ...bookingOverrides,
    };
    const room = {
        _id: 'room_1',
        room: 'booking-abc',
        type: 'P2P',
        timezone: 'Europe/Rome',
        calendarSequence: 0,
        async save() {},
    };
    const calls = { bookingFinds: [], updates: [], lifecycle: [], removed: [], added: [], webhooks: [] };
    const Booking = {
        findOne: (filter) => chain(filter.cancelTokenHash === booking.cancelTokenHash ? { ...booking } : null),
        find: (filter) => {
            calls.bookingFinds.push(filter);
            return chain(otherBookings);
        },
        async findOneAndUpdate(filter, update) {
            calls.updates.push({ filter, update });
            if (filter.startAt.getTime() !== booking.startAt.getTime()) return null;
            Object.assign(booking, update.$set);
            booking.rescheduleCount += update.$inc.rescheduleCount;
            return { ...booking };
        },
    };
    const replacements = {
        booking: Booking,
        profile: { findById: () => chain(profile) },
        eventType: { findOne: () => chain(type), find: () => chain([type]) },
        room: { find: () => chain([]), findById: async () => room },
        user: {},
        emailInvitation: {},
        emailQueue: { enqueue: async () => [] },
        lifecycle: {
            queueCalendarLifecycle: async (...args) => {
                calls.lifecycle.push(args);
            },
        },
        calendarSync: {
            getBusyIntervals: async () => calendarBusy,
            removeBookingFromCalendars: async (item) => calls.removed.push(item),
            addBookingToCalendars: async (item, details) => calls.added.push({ item, details }),
        },
        webhooks: {
            bookingData: (booking, extra) => ({ booking, ...extra }),
            emit: async (...args) => calls.webhooks.push(args),
        },
        config: { SAAS: { enabled: false }, MiroTalk: { P2P: { Join: 'https://p2p.example/join/' } } },
        saas: { isOwnerEntitled: async () => true },
    };
    const previous = {};
    for (const [key, modulePath] of Object.entries(MODULES)) {
        previous[key] = require.cache[modulePath];
        require.cache[modulePath] = { id: modulePath, filename: modulePath, loaded: true, exports: replacements[key] };
    }
    delete require.cache[CONTROLLER_PATH];
    const controller = require(CONTROLLER_PATH);
    return {
        controller,
        booking,
        room,
        calls,
        cleanup() {
            delete require.cache[CONTROLLER_PATH];
            for (const [key, modulePath] of Object.entries(MODULES)) {
                if (previous[key]) require.cache[modulePath] = previous[key];
                else delete require.cache[modulePath];
            }
        },
    };
}

function response() {
    return {
        statusCode: 200,
        status(code) {
            this.statusCode = code;
            return this;
        },
        json(body) {
            this.body = body;
            return this;
        },
    };
}

async function reschedule(harness, startAt) {
    const res = response();
    await harness.controller.rescheduleBooking(
        { params: { token: TOKEN }, body: { startAt: startAt.toISOString() } },
        res
    );
    return res;
}

test('a guest moves a booking: booking, room and calendar invite are updated together', async (t) => {
    const harness = load();
    t.after(harness.cleanup);

    const res = await reschedule(harness, at(3));
    await new Promise((resolve) => setImmediate(resolve));

    assert.equal(res.statusCode, 200);
    assert.equal(harness.booking.startAt.getTime(), at(3).getTime());
    assert.equal(harness.booking.endAt.getTime(), at(3).getTime() + 30 * 60000);
    assert.equal(harness.booking.rescheduleCount, 1);
    assert.equal(harness.calls.updates[0].filter.startAt.getTime(), at(1).getTime());
    assert.deepEqual(harness.calls.bookingFinds[0]._id, { $ne: 'booking_1' });
    assert.equal(harness.room.startAt.getTime(), at(3).getTime());
    const romeTime = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Europe/Rome',
        hour: '2-digit',
        minute: '2-digit',
    }).format(at(3));
    assert.equal(harness.room.time, romeTime);
    assert.equal(harness.room.calendarSequence, 1);
    assert.equal(harness.calls.lifecycle[0][1], 'update');
    assert.match(harness.calls.lifecycle[0][2], /Ada Guest rescheduled this meeting to /);
    assert.match(harness.calls.lifecycle[0][3], /^Rescheduled: Intro call with Host - /);
    assert.equal(harness.calls.removed.length, 1);
    assert.equal(harness.calls.added[0].details.title, 'Intro call with Ada Guest');
    const [[userId, event, data]] = harness.calls.webhooks;
    assert.deepEqual([userId, event], ['host_1', 'booking.rescheduled']);
    assert.equal(data.previousStartAt.getTime(), at(1).getTime());
    assert.notEqual(new Date(data.booking.startAt).getTime(), at(1).getTime());
});

test('a time taken by another booking or the host calendar is refused', async (t) => {
    const taken = load({
        otherBookings: [{ startAt: at(3), endAt: at(3.5), occupiedStartAt: at(3), occupiedEndAt: at(3.5) }],
    });
    t.after(taken.cleanup);
    const busy = load({ calendarBusy: [{ startAt: at(5), endAt: at(6) }] });
    t.after(busy.cleanup);

    assert.equal((await reschedule(taken, at(3))).statusCode, 409);
    assert.equal(taken.calls.updates.length, 0);
    assert.equal((await reschedule(busy, at(5))).statusCode, 409);
    assert.equal(busy.calls.lifecycle.length, 0);
});

test("the booking's own event in the host calendar does not block moving it by a few minutes", async (t) => {
    const startAt = at(1);
    const endAt = new Date(startAt.getTime() + 30 * 60000);
    const harness = load({
        booking: { externalEvents: [{ provider: 'google', connectionId: 'c1', eventId: 'e1' }] },
        calendarBusy: [{ startAt, endAt }],
    });
    t.after(harness.cleanup);

    const res = await reschedule(harness, new Date(startAt.getTime() + 15 * 60000));

    assert.equal(res.statusCode, 200);
});

test('canceled, past or too-often-moved bookings cannot be rescheduled', async (t) => {
    const cases = [
        { status: 'canceled' },
        { startAt: new Date(Date.now() - HOUR), endAt: new Date(Date.now() - HOUR / 2) },
        { rescheduleCount: 5 },
    ];
    for (const booking of cases) {
        const harness = load({ booking });
        t.after(harness.cleanup);
        const res = await reschedule(harness, at(3));
        assert.equal(res.statusCode, 409);
        assert.equal(harness.calls.updates.length, 0);
    }

    const disabledType = load({ eventType: { enabled: false } });
    t.after(disabledType.cleanup);
    const blocked = await reschedule(disabledType, at(3));
    assert.equal(blocked.statusCode, 409);
    assert.match(blocked.body.message, /meeting type is no longer offered/);

    const harness = load({ booking: { rescheduleCount: 5 } });
    t.after(harness.cleanup);
    const manage = response();
    await harness.controller.getCancellation({ params: { token: TOKEN } }, manage);
    assert.equal(manage.body.canReschedule, false);
    assert.match(manage.body.rescheduleBlockedReason, /cannot be rescheduled again/);
});
