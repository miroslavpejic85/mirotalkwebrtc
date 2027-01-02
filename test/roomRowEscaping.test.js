'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const { validateEmailList } = require('../backend/common/emailUtils');
const { isValidEmail } = require('../backend/common/utils');
const { i18nGlobals } = require('./helpers/i18n');

const source = fs.readFileSync(path.join(__dirname, '../frontend/js/client.js'), 'utf8');
const PAYLOAD = `"><img src=x onerror=alert(1)>`;

function extractFunction(name) {
    const match = source.match(new RegExp(`^function ${name}\\([\\s\\S]*?^}`, 'm'));
    assert.ok(match, `${name} not found in client.js`);
    return match[0];
}

function renderRow(room, allowedRooms = ['*'], isMobile = false) {
    const service = { Visible: true };
    const context = {
        ...i18nGlobals(),
        window: {},
        config: { MiroTalk: { P2P: service, SFU: service, C2C: service, BRO: service }, BUTTONS: { shareRoom: true } },
        user: { allowedRooms, allowedRoomsALL: allowedRooms.includes('*') },
        isMobile,
        ROOM_TYPE_LABELS: {},
        DEFAULT_DURATION_MIN: 30,
        DURATION_OPTIONS: [30, 60],
    };
    const functions = [
        'escapeHtml',
        'buildCustomDropdownHTML',
        'formatDurationLabel',
        'buildDurationDropdownOptions',
        'buildDurationSelectHTML',
        'getRow',
    ];
    vm.runInNewContext(functions.map(extractFunction).join('\n'), context);
    return context.getRow({ _id: '1', type: 'SFU', date: '2999-01-01', time: '10:00', duration: 30, ...room }).join('');
}

test('room rows escape every stored field', () => {
    for (const field of ['type', 'tag', 'email', 'phone', 'date', 'time', 'room']) {
        const html = renderRow({ [field]: PAYLOAD });
        assert.ok(!html.includes('<img'), `${field} is not escaped`);
        assert.ok(html.includes('&quot;&gt;&lt;img'), `${field} is not rendered`);
    }
});

test('room rows escape restricted room choices', () => {
    assert.ok(!renderRow({ room: PAYLOAD }, ['one', PAYLOAD]).includes('<img'));
});

test('room rows leave a missing phone empty', () => {
    assert.match(renderRow({}), /id="1_phone"[^>]* value=""/);
});

test('date and time pickers suppress the on-screen keyboard on phones only', () => {
    const keyboardOff = /id="1_(date|time)"[^>]* inputmode="none"/g;
    assert.equal(renderRow({}, ['*'], true).match(keyboardOff)?.length, 2);
    assert.doesNotMatch(renderRow({}), keyboardOff);
});

test('phones share an upcoming room from its card, without opening the menu', () => {
    const shareButton = /<button id="1_share"[^>]* class="action-icon"/;
    assert.match(renderRow({}, ['*'], true), shareButton);
    assert.doesNotMatch(renderRow({}), /1_share/);
    assert.doesNotMatch(renderRow({ date: '2000-01-01' }, ['*'], true), /1_share/);
});

test('booked rooms show an escaped guest badge and lock only the schedule', () => {
    const html = renderRow({ booking: { id: 'b1', guestName: PAYLOAD, endAt: '2999-01-01T10:30:00.000Z' } });

    assert.match(html, /room-link-badge/);
    assert.ok(!html.includes('<img'));
    assert.match(html, /id="1_date"[^>]* readonly/);
    assert.match(html, /id="1_time"[^>]* readonly/);
    assert.match(html, /cd-disabled" data-dropdown-id="1_duration"/);
    assert.doesNotMatch(html, /id="1_tag"[^>]* readonly/);

    const regular = renderRow({ booking: null });
    assert.doesNotMatch(regular, /room-link-badge/);
    assert.doesNotMatch(regular, /readonly/);
});

test('event rooms show a badge and lock what the event controls', () => {
    const html = renderRow({ event: { id: 'e1', published: true } });

    assert.match(html, /room-link-badge[^>]*Public event/);
    for (const field of ['tag', 'date', 'time']) {
        assert.match(html, new RegExp(`id="1_${field}"[^>]* readonly`));
    }
    for (const field of ['type', 'duration']) {
        assert.match(html, new RegExp(`cd-disabled" data-dropdown-id="1_${field}"`));
    }
    assert.doesNotMatch(html, /id="1_room"[^>]* readonly/);
});

test('room quick filters select by date, guest booking or event', () => {
    const context = {
        window: {
            __roomLinks: { a: { booking: { id: 'b1' }, event: null }, b: { booking: null, event: { id: 'e1' } } },
        },
    };
    vm.runInNewContext(['getRoomLink', 'roomMatchesFilter'].map(extractFunction).join('\n'), context);
    const today = new Date().toISOString().split('T')[0];
    const rows = [
        ['a', '2999-01-01'],
        ['b', today],
        ['c', '2000-01-01'],
    ].map(([id, value]) => ({ id, querySelector: () => ({ value }) }));
    const matches = (filter) =>
        rows
            .filter((row) => context.roomMatchesFilter(row, filter))
            .map((row) => row.id)
            .join('');

    assert.deepEqual(['all', 'today', 'upcoming', 'past', 'booked', 'events'].map(matches), [
        'abc',
        'b',
        'ab',
        'c',
        'a',
        'b',
    ]);
});

test('email validators reject markup in quoted local parts', () => {
    const markup = `"${PAYLOAD}"@example.com`;
    assert.deepEqual(validateEmailList([markup]).invalid, [markup]);
    assert.notEqual(isValidEmail(markup), true);

    for (const email of ['guest.name+tag@example.com', '"john doe"@example.com']) {
        assert.deepEqual(validateEmailList([email]).valid, [email]);
        assert.equal(isValidEmail(email), true);
    }
});

test('rooms sort by date in both directions with past ones last', () => {
    const context = {};
    vm.runInNewContext(extractFunction('compareRoomDates'), context);
    const sort = (direction) =>
        ['2999-01-02 09:00', '2000-01-01 10:00', '2999-01-01 14:00', '2999-01-01 09:30'].sort((a, b) =>
            context.compareRoomDates(a, b, direction)
        );

    assert.deepEqual(sort(1), ['2999-01-01 09:30', '2999-01-01 14:00', '2999-01-02 09:00', '2000-01-01 10:00']);
    assert.deepEqual(sort(-1), ['2999-01-02 09:00', '2999-01-01 14:00', '2999-01-01 09:30', '2000-01-01 10:00']);
});

function renderUser(user, userId = 'self') {
    const context = { ...i18nGlobals(), userId };
    const functions = ['escapeHtml', 'buildCustomDropdownHTML', 'getUserPlan', 'getUserRow', 'userCellRender'];
    vm.runInNewContext(functions.map(extractFunction).join('\n'), context);
    const cells = context.getUserRow({ _id: '1', username: 'Anna', email: 'anna@example.com', active: true, ...user });
    return { cells, read: (index, type) => context.userCellRender(cells[index], type) };
}

test('user rows escape every stored field', () => {
    for (const user of [{ username: PAYLOAD }, { email: PAYLOAD }, { allowedRooms: [PAYLOAD] }]) {
        const html = renderUser({ ...user, invitationPending: true, twoFactorEnabled: true }).cells.join('');
        assert.ok(!html.includes('<img'), `${Object.keys(user)} is not escaped`);
        assert.ok(html.includes('&quot;&gt;&lt;img'), `${Object.keys(user)} is not rendered`);
    }
});

test('users are searched and sorted by the values they show', () => {
    const { read } = renderUser({
        role: 'guest',
        allow: ['SFU'],
        allowedRooms: ['one', 'two'],
        createdAt: '2026-03-02T10:00:00.000Z',
        subscriptionType: 'yearly',
        subscriptionStatus: 'active',
        subscriptionExpiresAt: '2999-01-01T00:00:00.000Z',
    });
    const values = ['Anna', 'anna@example.com', 'guest', 'SFU', 'one, two', 'Active', 'Off', 'Annual'];
    assert.deepEqual(
        values.map((_, index) => read(index, 'sort')),
        values
    );
    assert.deepEqual(
        values.map((_, index) => read(index, 'filter')),
        values
    );
    assert.equal(read(8, 'sort'), '2026-03-02');
    assert.equal(renderUser({ subscriptionManagedByStripe: true }).read(7, 'filter'), 'None Stripe managed');
});

test('only the link that opens a room here carries the SFU token, never a shared one', () => {
    const SFU = { Join: 'https://sfu.example.com/join/' };
    const P2P = { Join: 'https://p2p.example.com/join/' };
    const context = { config: { MiroTalk: { SFU, P2P } }, tokens: { sfu: 'my-token' } };
    vm.runInNewContext(['getOwnJoinURL', 'getRoomURL'].map(extractFunction).join('\n'), context);

    assert.equal(
        context.getOwnJoinURL({ type: 'SFU', room: 'r1' }),
        'https://sfu.example.com/join/?room=r1&token=my-token'
    );
    assert.equal(context.getOwnJoinURL({ type: 'P2P', room: 'r1' }), 'https://p2p.example.com/join/r1');
    assert.equal(context.getRoomURL({ type: 'SFU', room: 'r1' }), 'https://sfu.example.com/join/?room=r1');
    assert.equal((source.match(/getOwnJoinURL\(/g) || []).length, 2, 'used only by joinRoom');
});
