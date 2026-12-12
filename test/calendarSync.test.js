'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const SYNC_PATH = path.resolve(__dirname, '../backend/lib/calendarSync.js');
const BOOKING_PATH = path.resolve(__dirname, '../backend/models/booking.js');
const CONNECTION_PATH = path.resolve(__dirname, '../backend/models/calendarConnection.js');

process.env.SERVER_URL = 'https://webrtc.example.com';
process.env.JWT_KEY = 'calendar-sync-test-key';
process.env.CALENDAR_SYNC_GOOGLE_CLIENT_ID = 'google-client';
process.env.CALENDAR_SYNC_GOOGLE_CLIENT_SECRET = 'google-secret';
process.env.CALENDAR_SYNC_MICROSOFT_CLIENT_ID = 'ms-client';
process.env.CALENDAR_SYNC_MICROSOFT_CLIENT_SECRET = 'ms-secret';

function matches(doc, filter) {
    return Object.entries(filter).every(([key, value]) => {
        if (value && Array.isArray(value.$in)) return value.$in.map(String).includes(String(doc[key]));
        return String(doc[key]) === String(value);
    });
}

function loadSync(routes) {
    const state = { connections: [], calls: [], bookingPushes: [], bookingConfirmed: true, upserts: [] };
    const CalendarConnection = {
        find(filter) {
            const docs = state.connections.filter((doc) => matches(doc, filter));
            return { select: async () => docs, lean: async () => docs };
        },
        async updateOne(query, update) {
            const doc = state.connections.find((item) => String(item._id) === String(query._id));
            if (doc) Object.assign(doc, update.$set);
        },
        async findOneAndUpdate(query, update) {
            state.upserts.push(update);
            return { ...query, ...update.$setOnInsert, ...update.$set };
        },
    };
    const Booking = {
        async findOneAndUpdate(query, update) {
            state.bookingPushes.push(update.$push.externalEvents.$each);
            return state.bookingConfirmed ? { _id: query._id } : null;
        },
        async updateOne() {},
    };
    require.cache[BOOKING_PATH] = { id: BOOKING_PATH, filename: BOOKING_PATH, loaded: true, exports: Booking };
    require.cache[CONNECTION_PATH] = {
        id: CONNECTION_PATH,
        filename: CONNECTION_PATH,
        loaded: true,
        exports: CalendarConnection,
    };
    delete require.cache[SYNC_PATH];
    const sync = require(SYNC_PATH);
    sync._setHttpClient(async (options) => {
        state.calls.push(options);
        const handler = routes.find(([pattern]) => options.url.includes(pattern));
        if (!handler) throw new Error(`Unexpected request ${options.method} ${options.url}`);
        return { data: await handler[1](options) };
    });
    return { sync, state };
}

// Builds a stored connection the same way the OAuth callback does.
async function connectedFixture(provider, overrides = {}) {
    const { sync, state } = loadSync([
        ['/token', () => ({ access_token: 'old-access', refresh_token: 'refresh-1', expires_in: 3600 })],
        ['userinfo', () => ({ email: 'host@example.com' })],
        ['graph.microsoft.com/v1.0/me?', () => ({ mail: 'host@example.com' })],
    ]);
    await sync.completeAuthorization(provider, 'auth-code', 'user-1');
    const stored = state.upserts[0].$set;
    return {
        _id: `${provider}-connection`,
        userId: 'user-1',
        provider,
        checkConflicts: true,
        addBookings: true,
        status: 'active',
        lastError: '',
        ...stored,
        ...overrides,
    };
}

function httpError(status, data) {
    return Object.assign(new Error(`Request failed with status code ${status}`), { response: { status, data } });
}

test('OAuth state is accepted only with the matching browser nonce and provider', () => {
    const { sync } = loadSync([]);
    const { url, nonce } = sync.createAuthorization('google', 'user-1');
    const authorizeUrl = new URL(url);
    const stateValue = authorizeUrl.searchParams.get('state');

    assert.equal(authorizeUrl.origin, 'https://accounts.google.com');
    assert.equal(
        authorizeUrl.searchParams.get('redirect_uri'),
        'https://webrtc.example.com/api/v1/booking/calendars/google/callback'
    );
    assert.equal(authorizeUrl.searchParams.get('access_type'), 'offline');
    assert.equal(sync.verifyState(stateValue, 'google', nonce), 'user-1');
    assert.equal(sync.verifyState(stateValue, 'google', 'other-nonce'), null);
    assert.equal(sync.verifyState(stateValue, 'google', undefined), null);
    assert.equal(sync.verifyState(stateValue, 'microsoft', nonce), null);
    assert.equal(sync.verifyState(`${stateValue.slice(0, -2)}AA`, 'google', nonce), null);
});

test('connecting stores tokens encrypted with the account email', async () => {
    const connection = await connectedFixture('google');

    assert.equal(connection.accountEmail, 'host@example.com');
    assert.equal(connection.status, 'active');
    assert.ok(connection.refreshToken && !connection.refreshToken.includes('refresh-1'));
    assert.ok(connection.accessToken && !connection.accessToken.includes('old-access'));
});

test('Google busy times refresh an expired token and are cached for public slot lookups', async () => {
    const fixture = await connectedFixture('google', { accessTokenExpiresAt: new Date(Date.now() - 1000) });
    const { sync, state } = loadSync([
        ['/token', () => ({ access_token: 'new-access', expires_in: 3600 })],
        [
            '/freeBusy',
            (options) => {
                assert.equal(options.headers.Authorization, 'Bearer new-access');
                return {
                    calendars: {
                        primary: { busy: [{ start: '2026-12-14T09:00:00Z', end: '2026-12-14T10:00:00Z' }] },
                    },
                };
            },
        ],
    ]);
    state.connections.push(fixture);
    const from = new Date('2026-12-14T00:00:00Z');
    const to = new Date('2026-12-15T00:00:00Z');

    const busy = await sync.getBusyIntervals('user-1', from, to);
    await sync.getBusyIntervals('user-1', from, to);

    assert.deepEqual(busy, [{ startAt: new Date('2026-12-14T09:00:00Z'), endAt: new Date('2026-12-14T10:00:00Z') }]);
    assert.equal(state.calls.filter((call) => call.url.includes('/token')).length, 1);
    assert.match(state.calls[0].data, /grant_type=refresh_token/);
    assert.match(state.calls[0].data, /refresh_token=refresh-1/);
    assert.equal(state.calls.filter((call) => call.url.includes('/freeBusy')).length, 1);
    assert.ok(fixture.accessToken && !fixture.accessToken.includes('new-access'));

    await sync.getBusyIntervals('user-1', from, to, { fresh: true });
    assert.equal(state.calls.filter((call) => call.url.includes('/freeBusy')).length, 2);
});

test('Outlook busy times skip free and canceled events, follow pages, and keep rotated refresh tokens', async () => {
    const fixture = await connectedFixture('microsoft', { accessTokenExpiresAt: new Date(Date.now() - 1000) });
    const previousRefreshToken = fixture.refreshToken;
    const { sync, state } = loadSync([
        ['/token', () => ({ access_token: 'ms-access', refresh_token: 'refresh-2', expires_in: 3600 })],
        [
            'page=2',
            () => ({
                value: [
                    {
                        showAs: 'oof',
                        start: { dateTime: '2026-12-14T15:00:00.0000000' },
                        end: { dateTime: '2026-12-14T16:00:00.0000000' },
                    },
                ],
            }),
        ],
        [
            '/me/calendarView',
            (options) => {
                assert.equal(options.headers.Prefer, 'outlook.timezone="UTC"');
                return {
                    value: [
                        {
                            showAs: 'busy',
                            start: { dateTime: '2026-12-14T09:00:00.0000000' },
                            end: { dateTime: '2026-12-14T10:00:00.0000000' },
                        },
                        {
                            showAs: 'free',
                            start: { dateTime: '2026-12-14T11:00:00.0000000' },
                            end: { dateTime: '2026-12-14T12:00:00.0000000' },
                        },
                        {
                            showAs: 'busy',
                            isCancelled: true,
                            start: { dateTime: '2026-12-14T13:00:00.0000000' },
                            end: { dateTime: '2026-12-14T14:00:00.0000000' },
                        },
                    ],
                    '@odata.nextLink': 'https://graph.microsoft.com/v1.0/me/calendarView?page=2',
                };
            },
        ],
    ]);
    state.connections.push(fixture);

    const busy = await sync.getBusyIntervals(
        'user-1',
        new Date('2026-12-14T00:00:00Z'),
        new Date('2026-12-15T00:00:00Z')
    );

    assert.deepEqual(
        busy.map((item) => [item.startAt.toISOString(), item.endAt.toISOString()]),
        [
            ['2026-12-14T09:00:00.000Z', '2026-12-14T10:00:00.000Z'],
            ['2026-12-14T15:00:00.000Z', '2026-12-14T16:00:00.000Z'],
        ]
    );
    assert.notEqual(fixture.refreshToken, previousRefreshToken);
});

test('revoked calendar access keeps the booking page available and asks the host to reconnect', async () => {
    const fixture = await connectedFixture('google', { accessTokenExpiresAt: new Date(Date.now() - 1000) });
    const { sync, state } = loadSync([['/token', () => Promise.reject(httpError(400, { error: 'invalid_grant' }))]]);
    state.connections.push(fixture);

    const busy = await sync.getBusyIntervals(
        'user-1',
        new Date('2026-12-14T00:00:00Z'),
        new Date('2026-12-15T00:00:00Z')
    );

    assert.deepEqual(busy, []);
    assert.equal(fixture.status, 'error');
    assert.match(fixture.lastError, /Reconnect/);
});

test('new bookings are written to the calendar and removed again if canceled meanwhile', async () => {
    const fixture = await connectedFixture('google');
    const { sync, state } = loadSync([
        ['/calendars/primary/events/evt-1', () => ({})],
        [
            '/calendars/primary/events',
            (options) => {
                assert.match(options.url, /sendUpdates=none/);
                assert.equal(options.data.summary, 'Intro call with Ada');
                assert.equal(options.data.start.dateTime, '2026-12-14T09:00:00.000Z');
                return { id: 'evt-1' };
            },
        ],
    ]);
    state.connections.push(fixture);
    const booking = {
        _id: 'booking-1',
        userId: 'user-1',
        startAt: new Date('2026-12-14T09:00:00Z'),
        endAt: new Date('2026-12-14T09:30:00Z'),
    };
    const details = { title: 'Intro call with Ada', description: 'Guest: Ada', location: 'https://p2p.example/join/x' };

    const created = await sync.addBookingToCalendars(booking, details);
    assert.deepEqual(created, [{ provider: 'google', connectionId: 'google-connection', eventId: 'evt-1' }]);
    assert.equal(state.bookingPushes.length, 1);

    state.bookingConfirmed = false;
    assert.deepEqual(await sync.addBookingToCalendars(booking, details), []);
    const deletes = state.calls.filter((call) => call.method === 'DELETE');
    assert.equal(deletes.length, 1);
    assert.match(deletes[0].url, /events\/evt-1\?sendUpdates=none/);
});
