'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const config = require('../backend/config');
const BookingProfile = require('../backend/models/bookingProfile');
const Event = require('../backend/models/event');
const Room = require('../backend/models/room');
const User = require('../backend/models/users');
const {
    createEvent,
    updateEvent,
    getEventPageTheme,
    localSchedule,
    roomUrl,
    scheduleInput,
    textInput,
} = require('../backend/controllers/events');

const query = (value) => ({ select: () => query(value), lean: async () => value });

async function call(handler, body) {
    const res = {
        statusCode: 200,
        status(code) {
            this.statusCode = code;
            return this;
        },
        json(value) {
            this.body = value;
        },
    };
    const details = { title: 'Launch', date: '2999-01-01', time: '10:00', timezone: 'UTC', duration: 60 };
    await handler({ params: { id: 'event_1' }, user: {}, body: { ...details, ...body } }, res);
    return res;
}

test('event schedules preserve organizer wall time', () => {
    const schedule = scheduleInput({
        date: '2026-10-25',
        time: '09:30',
        timezone: 'Europe/Rome',
        duration: 60,
    });

    assert.equal(schedule.error, undefined);
    assert.deepEqual(localSchedule(schedule.startAt, schedule.timezone), { date: '2026-10-25', time: '09:30' });
});

test('event schedule rejects nonexistent DST wall time', () => {
    const schedule = scheduleInput({
        date: '2026-03-29',
        time: '02:30',
        timezone: 'Europe/Rome',
        duration: 60,
    });

    assert.equal(schedule.error, 'Select a valid event date, time, and timezone');
});

test('event text is validated before linked room updates', () => {
    assert.equal(textInput({ title: ' ', description: '' }).error, 'Event title is required');
    assert.equal(
        textInput({ title: 'Event', description: 'x'.repeat(4001) }).error,
        'Event description cannot exceed 4000 characters'
    );
    assert.equal(
        textInput({ title: 'Event', imageUrl: 'file:///tmp/image.jpg' }).error,
        'Enter a valid HTTP or HTTPS image URL'
    );
    assert.equal(
        textInput({ title: 'Event', imageUrl: 'https://cdn.example.com/event.jpg' }).imageUrl,
        'https://cdn.example.com/event.jpg'
    );
});

test('event room links follow meeting service configuration', () => {
    assert.equal(
        roomUrl({ type: 'P2P', room: 'team room' }),
        `${config.MiroTalk.P2P.Join}${encodeURIComponent('team room')}`
    );
    assert.equal(
        roomUrl({ type: 'SFU', room: 'team room' }),
        `${config.MiroTalk.SFU.Join}?room=${encodeURIComponent('team room')}`
    );
});

test('a new event uses the chosen theme, or the one of the host booking page', async (t) => {
    let profile = { theme: 'ocean' };
    t.mock.method(User, 'findOne', () => query({ _id: 'host_1', role: 'admin', email: 'host@example.com' }));
    t.mock.method(BookingProfile, 'findOne', () => query(profile));
    const createRoom = t.mock.method(Room, 'create', async (room) => ({ ...room, _id: 'room_1' }));
    t.mock.method(Event, 'create', async (event) => ({ ...event, _id: 'event_1' }));

    assert.equal((await call(createEvent, { theme: 'dark' })).body.theme, 'dark');
    assert.equal((await call(createEvent)).body.theme, 'ocean');
    profile = null;
    assert.equal((await call(createEvent)).body.theme, 'light');

    const rooms = createRoom.mock.callCount();
    const invalid = await call(createEvent, { theme: 'neon' });
    assert.equal(invalid.statusCode, 400);
    assert.equal(invalid.body.message, 'Select a valid event page theme');
    assert.equal(createRoom.mock.callCount(), rooms);
});

test('editing an event keeps its theme unless a valid one is sent', async (t) => {
    const event = { _id: 'event_1', roomType: 'SFU', theme: 'dark', save: async () => {} };
    t.mock.method(User, 'findOne', () => query({ _id: 'host_1', role: 'admin' }));
    t.mock.method(Event, 'findOne', async () => event);
    t.mock.method(Room, 'findById', async () => null);

    assert.equal((await call(updateEvent)).body.theme, 'dark');
    assert.equal((await call(updateEvent, { theme: 'neon' })).statusCode, 400);
    assert.equal(event.theme, 'dark');
    assert.equal((await call(updateEvent, { theme: 'auto' })).body.theme, 'auto');
});

test('the event page falls back to the light theme', async (t) => {
    let find = () => query({ theme: 'dark' });
    t.mock.method(Event, 'findOne', (filter) => {
        assert.deepEqual(filter, { slug: 'launch', published: true });
        return find();
    });
    assert.equal(await getEventPageTheme('launch'), 'dark');
    find = () => query({});
    assert.equal(await getEventPageTheme('launch'), 'light');
    find = () => query(null);
    assert.equal(await getEventPageTheme('launch'), 'light');
    find = () => {
        throw new Error('offline');
    };
    assert.equal(await getEventPageTheme('launch'), 'light');
});
