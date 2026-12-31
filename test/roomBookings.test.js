'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const backend = (file) => path.resolve(__dirname, '../backend', file);
const CONTROLLER_PATH = backend('controllers/rooms.js');
const ROOM_BOOKINGS_PATH = backend('lib/roomBookings.js');
const HOUR = 3600000;

function load({ bookingEndAt = new Date(Date.now() + HOUR), booked = true } = {}) {
    const calls = { removedFromCalendars: [], lifecycle: [], roomUpdates: [] };
    const room = {
        _id: 'room_1',
        userId: 'host_1',
        type: 'P2P',
        tag: 'Intro call',
        date: '2999-01-01',
        time: '10:00',
        timezone: 'Europe/Rome',
        duration: 30,
        calendarSequence: 0,
        toJSON: () => ({ _id: 'room_1', tag: 'Intro call' }),
    };
    const rooms = new Map([['room_1', room]]);
    const booking = {
        _id: 'booking_1',
        roomId: 'room_1',
        guestName: 'Ada Guest',
        guestEmail: 'ada@example.com',
        status: 'confirmed',
        endAt: bookingEndAt,
    };
    const query = (value) => {
        const promise = Promise.resolve(value);
        promise.select = () => query(value);
        promise.lean = () => promise;
        return promise;
    };
    const exportsByPath = {
        [backend('models/room.js')]: {
            find: () => query([...rooms.values()]),
            findById: (id) => query(rooms.get(id) || null),
            async findByIdAndUpdate(id, update) {
                calls.roomUpdates.push(update);
                return { ...room, ...update.$set };
            },
            async findByIdAndDelete(id) {
                const deleted = rooms.get(id);
                rooms.delete(id);
                return deleted;
            },
        },
        [backend('models/users.js')]: { findOne: () => query({ _id: 'host_1', allow: ['*'], allowedRooms: ['*'] }) },
        [backend('models/booking.js')]: {
            find: (filter) =>
                query(
                    booked && booking.status === filter.status && filter.roomId.$in.includes('room_1') ? [booking] : []
                ),
            async findOneAndUpdate(filter, update) {
                if (!booked || filter.roomId !== booking.roomId || booking.status !== filter.status) return null;
                if (booking.endAt <= filter.endAt.$gt) return null;
                Object.assign(booking, update.$set);
                return booking;
            },
        },
        [backend('lib/calendarSync.js')]: {
            removeBookingFromCalendars: async (item) => calls.removedFromCalendars.push(item._id),
        },
        [backend('lib/calendarLifecycle.js')]: {
            hasCalendarChanges: () => false,
            ensureCalendarIdentity: async (item) => item,
            getCalendarAudience: async () => ({ recipients: [] }),
            queueCalendarLifecycle: async (_room, kind) => calls.lifecycle.push(kind),
        },
        [backend('lib/roomReminders.js')]: { computeReminderAt: () => null },
        [backend('lib/invitationLimits.js')]: { exceedsDailyCap: async () => ({ exceeded: false }) },
        [backend('common/utils.js')]: { isAdmin: async () => false },
    };
    const previous = new Map();
    for (const [modulePath, exports] of Object.entries(exportsByPath)) {
        previous.set(modulePath, require.cache[modulePath]);
        require.cache[modulePath] = { id: modulePath, filename: modulePath, loaded: true, exports };
    }
    delete require.cache[ROOM_BOOKINGS_PATH];
    delete require.cache[CONTROLLER_PATH];
    const controller = require(CONTROLLER_PATH);
    return {
        booking,
        rooms,
        calls,
        async call(handler, { params = { id: 'room_1', userId: 'host_1' }, body = {} } = {}) {
            const res = {
                statusCode: 200,
                locals: {},
                status(code) {
                    this.statusCode = code;
                    return this;
                },
                json(value) {
                    this.body = value;
                    return this;
                },
                send(value) {
                    return this.json(value);
                },
            };
            await controller[handler]({ params, body, user: { email: 'host@example.com', username: 'host' } }, res);
            return res;
        },
        cleanup() {
            delete require.cache[ROOM_BOOKINGS_PATH];
            delete require.cache[CONTROLLER_PATH];
            for (const [modulePath, cached] of previous) {
                if (cached) require.cache[modulePath] = cached;
                else delete require.cache[modulePath];
            }
        },
    };
}

test('room responses include the guest booking without its private details', async (t) => {
    const harness = load();
    t.after(harness.cleanup);
    const booking = { id: 'booking_1', guestName: 'Ada Guest', endAt: harness.booking.endAt };

    assert.deepEqual((await harness.call('roomFindBy')).body, [{ _id: 'room_1', tag: 'Intro call', booking }]);
    assert.deepEqual((await harness.call('roomGet')).body.booking, booking);
});

test('the schedule of a booked room is locked, other fields can still be saved', async (t) => {
    const harness = load();
    t.after(harness.cleanup);
    const row = { tag: 'New title', date: '2999-01-01', time: '10:00', timezone: 'Europe/Rome', duration: 30 };

    for (const change of [{ date: '2999-01-02' }, { time: '11:00' }, { timezone: 'UTC' }, { duration: 60 }]) {
        const res = await harness.call('roomUpdate', { body: { ...row, ...change } });
        assert.equal(res.statusCode, 409);
        assert.equal(res.body.code, 'ROOM_BOOKED');
    }
    assert.equal(harness.calls.roomUpdates.length, 0);

    const saved = await harness.call('roomUpdate', { body: row });
    assert.equal(saved.statusCode, 200);
    assert.deepEqual(harness.calls.roomUpdates[0].$set, { tag: 'New title' });
});

test('rooms without a booking can still be moved', async (t) => {
    const harness = load({ booked: false });
    t.after(harness.cleanup);

    const res = await harness.call('roomUpdate', { body: { time: '11:00' } });

    assert.equal(res.statusCode, 200);
    assert.equal(harness.calls.roomUpdates[0].$set.time, '11:00');
});

test('deleting a booked room cancels its booking and frees the calendar', async (t) => {
    for (const handler of ['roomDelete', 'roomDeleteFindBy']) {
        const harness = load();
        t.after(harness.cleanup);

        const res = await harness.call(handler);

        assert.equal(res.statusCode, 200);
        assert.equal(harness.booking.status, 'canceled');
        assert.deepEqual(harness.calls.removedFromCalendars, ['booking_1']);
        assert.deepEqual(harness.calls.lifecycle, ['cancellation']);
        assert.equal(harness.rooms.size, 0);
    }
});

test('deleting the room of a finished meeting keeps the booking as history', async (t) => {
    const harness = load({ bookingEndAt: new Date(Date.now() - HOUR) });
    t.after(harness.cleanup);

    await harness.call('roomDelete');

    assert.equal(harness.booking.status, 'confirmed');
    assert.deepEqual(harness.calls.removedFromCalendars, []);
    assert.equal(harness.rooms.size, 0);
});
