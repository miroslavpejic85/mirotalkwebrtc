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

function chain(value) {
    return { select: () => chain(value), lean: async () => value, then: (resolve) => resolve(value) };
}

function matches(doc, filter) {
    return Object.entries(filter).every(([key, value]) => {
        if (value && typeof value === 'object' && '$ne' in value) return String(doc[key]) !== String(value.$ne);
        return String(doc[key]) === String(value);
    });
}

function load({ profile: profileOverrides = {}, types = [], booking = {} } = {}) {
    const profile = {
        _id: 'profile_1',
        userId: 'host_1',
        slug: 'miro',
        enabled: true,
        displayName: 'Miroslav',
        timezone: 'Europe/Rome',
        // Settings from before meeting types existed, copied into the default type.
        title: 'Consultation',
        description: 'Old page',
        roomType: 'SFU',
        durationMinutes: 45,
        bufferAfterMinutes: 10,
        ...profileOverrides,
    };
    const store = types.map((type, index) => ({
        _id: `type_${index + 1}`,
        profileId: 'profile_1',
        position: index,
        ...type,
    }));
    const EventType = {
        find: (filter) => chain(store.filter((doc) => matches(doc, filter)).map((doc) => ({ ...doc }))),
        async create(doc) {
            if (store.some((item) => item.profileId === doc.profileId && item.slug === doc.slug)) {
                throw Object.assign(new Error('duplicate'), { code: 11000 });
            }
            const created = { _id: `type_${store.length + 1}`, enabled: true, durationMinutes: 30, ...doc };
            store.push(created);
            return created;
        },
        countDocuments: async (filter) => store.filter((doc) => matches(doc, filter)).length,
        async findOneAndUpdate(filter, update) {
            const doc = store.find((item) => matches(item, filter));
            if (!doc) return null;
            Object.assign(doc, update.$set);
            return { ...doc };
        },
    };
    const replacements = {
        booking,
        profile: {
            findOne: (filter) => chain(matches(profile, filter) ? profile : null),
            async findOneAndUpdate(filter, update) {
                Object.assign(profile, update.$set);
                return { ...profile };
            },
        },
        eventType: EventType,
        room: {},
        user: { findOne: () => chain({ _id: 'host_1' }) },
        emailInvitation: {},
        emailQueue: {},
        lifecycle: {},
        calendarSync: {},
        webhooks: {},
        config: { SAAS: { enabled: false }, MiroTalk: {} },
        saas: { isOwnerEntitled: async () => true },
    };
    const previous = {};
    for (const [key, modulePath] of Object.entries(MODULES)) {
        previous[key] = require.cache[modulePath];
        require.cache[modulePath] = { id: modulePath, filename: modulePath, loaded: true, exports: replacements[key] };
    }
    delete require.cache[CONTROLLER_PATH];
    return {
        controller: require(CONTROLLER_PATH),
        store,
        profile,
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

const hash = crypto.createHash('sha256').update('guest-token').digest('hex');
const host = { user: { email: 'host@example.com', username: 'host' } };

test('a host without meeting types gets a default type copied from the old booking page', async (t) => {
    const harness = load();
    t.after(harness.cleanup);

    const res = response();
    await harness.controller.getPublicProfile({ params: { slug: 'miro' } }, res);

    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body.eventTypes, [
        { slug: 'consultation', title: 'Consultation', description: 'Old page', durationMinutes: 45, roomType: 'SFU' },
    ]);
    assert.equal(harness.store[0].bufferAfterMinutes, 10);
});

test('the public page lists only enabled types and an unknown or disabled type is not found', async (t) => {
    const harness = load({
        types: [
            { slug: 'intro', title: 'Intro', enabled: true, durationMinutes: 15 },
            { slug: 'demo', title: 'Demo', enabled: false, durationMinutes: 60 },
        ],
    });
    t.after(harness.cleanup);

    const page = response();
    await harness.controller.getPublicProfile({ params: { slug: 'miro' } }, page);
    const disabled = response();
    await harness.controller.getPublicSlots({ params: { slug: 'miro', type: 'demo' }, query: {} }, disabled);

    assert.deepEqual(
        page.body.eventTypes.map((type) => type.slug),
        ['intro']
    );
    assert.equal(page.body.durationMinutes, 15);
    assert.equal(disabled.statusCode, 404);
});

test('creating a meeting type validates input and generates a unique link from the title', async (t) => {
    const harness = load({ types: [{ slug: 'product-demo', title: 'Product demo', enabled: true }] });
    t.after(harness.cleanup);
    const create = async (body) => {
        const res = response();
        await harness.controller.createEventType({ ...host, body }, res);
        return res;
    };

    const created = await create({ title: 'Product démo!', durationMinutes: 60, roomType: 'SFU' });

    assert.equal(created.statusCode, 201);
    assert.equal(created.body.slug, 'product-demo-2');
    assert.equal((await create({ title: ' ' })).statusCode, 400);
    assert.equal((await create({ title: 'X', slug: 'cancel' })).statusCode, 400);
    assert.equal((await create({ title: 'X', durationMinutes: 7 })).statusCode, 400);
    assert.equal((await create({ title: 'X', roomType: 'ZOOM' })).statusCode, 400);
    assert.equal((await create({ title: 'X', slug: 'product-demo' })).statusCode, 409);
});

test('the last enabled meeting type cannot be turned off', async (t) => {
    const harness = load({
        types: [
            { slug: 'intro', title: 'Intro', enabled: true },
            { slug: 'demo', title: 'Demo', enabled: false },
        ],
    });
    t.after(harness.cleanup);

    const res = response();
    await harness.controller.updateEventType({ ...host, params: { id: 'type_1' }, body: { enabled: false } }, res);

    assert.equal(res.statusCode, 400);
    assert.equal(harness.store[0].enabled, true);
});

test('the host photo accepts only https links and can be cleared', async (t) => {
    const harness = load();
    t.after(harness.cleanup);
    const save = async (photoUrl) => {
        const res = response();
        await harness.controller.updateProfile({ ...host, body: { photoUrl } }, res);
        return res;
    };

    assert.equal((await save('https://example.com/me.jpg')).statusCode, 200);
    assert.equal(harness.profile.photoUrl, 'https://example.com/me.jpg');
    for (const bad of ['http://example.com/me.jpg', 'javascript:alert(1)', 'data:image/png;base64,AAAA', 'not a url']) {
        assert.equal((await save(bad)).statusCode, 400, bad);
    }
    assert.equal(harness.profile.photoUrl, 'https://example.com/me.jpg');
    assert.equal((await save('')).statusCode, 200);
    assert.equal(harness.profile.photoUrl, '');
});

test('the booking page theme accepts only known themes', async (t) => {
    const harness = load();
    t.after(harness.cleanup);
    const save = async (theme) => {
        const res = response();
        await harness.controller.updateProfile({ ...host, body: { theme } }, res);
        return res.statusCode;
    };

    assert.equal(await save('dark'), 200);
    for (const bad of ['neon', '', null, { $ne: 'light' }]) assert.equal(await save(bad), 400, String(bad));
    assert.equal(harness.profile.theme, 'dark');
});

test('booking and manage links open in the host theme, anything else in the default', async (t) => {
    const harness = load({
        profile: { theme: 'ocean' },
        booking: {
            findOne: ({ cancelTokenHash }) => chain(cancelTokenHash === hash ? { profileId: 'profile_1' } : null),
        },
    });
    t.after(harness.cleanup);
    const { getPageTheme } = harness.controller;

    assert.equal(await getPageTheme({ slug: 'miro' }), 'ocean');
    assert.equal(await getPageTheme({ token: 'guest-token' }), 'ocean');
    assert.equal(await getPageTheme({ token: 'wrong' }), 'light');
    assert.equal(await getPageTheme({ slug: 'unknown' }), 'light');
    harness.profile.theme = undefined;
    assert.equal(await getPageTheme({ slug: 'miro' }), 'light');
});

test('a failed theme lookup still opens the booking page', async (t) => {
    const harness = load({
        booking: {
            findOne: () => {
                throw new Error('database down');
            },
        },
    });
    t.after(harness.cleanup);
    assert.equal(await harness.controller.getPageTheme({ token: 'guest-token' }), 'light');
});
