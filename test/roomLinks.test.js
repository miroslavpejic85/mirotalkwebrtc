'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const backend = (file) => path.resolve(__dirname, '../backend', file);
const CONTROLLER_PATH = backend('controllers/rooms.js');
const EVENTS_CONTROLLER_PATH = backend('controllers/events.js');
const RELOADED = [CONTROLLER_PATH, EVENTS_CONTROLLER_PATH, backend('lib/roomLinks.js'), backend('lib/roomChanges.js')];
const HOUR = 3600000;

function load({ bookingEndAt = new Date(Date.now() + HOUR), booked = true, event = null } = {}) {
    const calls = { removedFromCalendars: [], lifecycle: [], roomUpdates: [], deletedRegistrations: [], webhooks: [] };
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
    const events = event
        ? [{ _id: 'event_1', roomId: 'room_1', published: true, duration: 30, async save() {}, ...event }]
        : [];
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
        [backend('models/users.js')]: {
            findOne: () => query({ _id: 'host_1', allow: ['P2P', 'SFU'], allowedRooms: ['*'] }),
        },
        [backend('models/booking.js')]: {
            find: (filter) =>
                query(
                    booked && booking.status === filter.status && filter.roomId.$in.includes('room_1') ? [booking] : []
                ),
            exists: async (filter) => booked && booking.status === filter.status,
            async findOneAndUpdate(filter, update) {
                if (!booked || filter.roomId !== booking.roomId || booking.status !== filter.status) return null;
                if (booking.endAt <= filter.endAt.$gt) return null;
                Object.assign(booking, update.$set);
                return booking;
            },
        },
        [backend('models/event.js')]: {
            find: () => query(events),
            findOne: async () => events[0] || null,
            exists: async () => events.length > 0,
            findOneAndDelete: async () => events.pop() || null,
        },
        [backend('models/eventRegistration.js')]: {
            async deleteMany(filter) {
                calls.deletedRegistrations.push(filter.eventId);
            },
        },
        [backend('middleware/saas.js')]: {},
        [backend('lib/calendarSync.js')]: {
            removeBookingFromCalendars: async (item) => calls.removedFromCalendars.push(item._id),
        },
        [backend('lib/webhooks.js')]: {
            bookingData: (booking, extra) => ({ booking, ...extra }),
            emit: async (...args) => calls.webhooks.push(args),
        },
        [backend('lib/calendarLifecycle.js')]: {
            hasCalendarChanges: (current, changes) =>
                ['date', 'time'].some((f) => changes[f] && changes[f] !== current[f]),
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
    for (const modulePath of RELOADED) delete require.cache[modulePath];
    const controller = { ...require(CONTROLLER_PATH), ...require(EVENTS_CONTROLLER_PATH) };
    return {
        booking,
        events,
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
            for (const modulePath of RELOADED) delete require.cache[modulePath];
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

    assert.deepEqual((await harness.call('roomFindBy')).body, [
        { _id: 'room_1', tag: 'Intro call', booking, event: null },
    ]);
    assert.deepEqual((await harness.call('roomGet')).body.booking, booking);
});

test('the schedule of a booked room is locked, other fields can still be saved', async (t) => {
    const harness = load();
    t.after(harness.cleanup);
    const row = { tag: 'New title', date: '2999-01-01', time: '10:00', timezone: 'Europe/Rome', duration: 30 };

    for (const change of [{ date: '2999-01-02' }, { time: '11:00' }, { timezone: 'UTC' }, { duration: 60 }]) {
        const res = await harness.call('roomUpdate', { body: { ...row, ...change } });
        assert.equal(res.statusCode, 409);
        assert.equal(res.body.code, 'ROOM_LOCKED');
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
        assert.equal(harness.calls.webhooks.length, 1);
        assert.equal(harness.calls.webhooks[0][1], 'booking.canceled');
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

const FUTURE = new Date(Date.now() + HOUR);

test('an event room is marked and only the event can change its title, type and schedule', async (t) => {
    const harness = load({ booked: false, event: { startAt: FUTURE } });
    t.after(harness.cleanup);

    assert.deepEqual((await harness.call('roomGet')).body.event, { id: 'event_1', published: true });
    for (const body of [{ tag: 'Other' }, { type: 'SFU' }, { time: '11:00' }]) {
        assert.equal((await harness.call('roomUpdate', { body })).body.code, 'ROOM_LOCKED');
    }
    assert.equal((await harness.call('roomUpdate', { body: { time: '10:00', phone: '123' } })).statusCode, 200);
    assert.deepEqual(harness.calls.roomUpdates[0].$set, { phone: '123' });
});

test('deleting an event room deletes the event', async (t) => {
    const harness = load({ booked: false, event: { startAt: FUTURE } });
    t.after(harness.cleanup);

    await harness.call('roomDelete');

    assert.equal(harness.events.length, 0);
    assert.deepEqual(harness.calls.deletedRegistrations, ['event_1']);
    assert.equal(harness.rooms.size, 0);
});

test('moving an event updates its room and notifies invited attendees', async (t) => {
    const harness = load({ booked: false, event: { startAt: FUTURE, roomType: 'P2P' } });
    t.after(harness.cleanup);
    const body = { title: 'Launch', date: '2999-01-01', time: '12:00', timezone: 'UTC', duration: 45, roomType: 'P2P' };

    assert.equal((await harness.call('updateEvent', { body })).statusCode, 200);
    assert.equal(harness.calls.roomUpdates[0].$set.time, '12:00');
    assert.deepEqual(harness.calls.lifecycle, ['update']);
});

test('deleting an event cancels attendee invitations only when it has not ended', async (t) => {
    for (const [startAt, lifecycle] of [
        [FUTURE, ['cancellation']],
        [new Date(Date.now() - HOUR), []],
    ]) {
        const harness = load({ booked: false, event: { startAt } });
        t.after(harness.cleanup);

        await harness.call('deleteEvent');

        assert.deepEqual(harness.calls.lifecycle, lifecycle);
        assert.deepEqual(harness.calls.deletedRegistrations, ['event_1']);
        assert.equal(harness.rooms.size, 0);
    }
});
