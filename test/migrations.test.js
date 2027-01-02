'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const migrationsDir = path.join(__dirname, '../database/migrations');

const getValue = (doc, field) => field.split('.').reduce((value, key) => value?.[key], doc);

// Supports only the filters the migrations use on users and rooms.
function matches(doc, filter) {
    return Object.entries(filter).every(([field, condition]) => {
        if (field === '$or') return condition.some((item) => matches(doc, item));
        const value = getValue(doc, field);
        if (condition && typeof condition === 'object' && '$exists' in condition) {
            return (value !== undefined) === condition.$exists;
        }
        return value === condition;
    });
}

function createDb(data) {
    const update = (doc, { $set = {}, $unset = {} }) => {
        Object.assign(doc, $set);
        for (const field of Object.keys($unset)) delete doc[field];
    };
    return {
        createCollection: async () => {},
        collection: (name) => {
            const docs = (data[name] ||= []);
            return {
                createIndex: async () => {},
                find: (filter = {}) => docs.filter((doc) => matches(doc, filter)),
                findOne: async (filter) => docs.find((doc) => matches(doc, filter)) || null,
                updateMany: async (filter, change) =>
                    docs.filter((doc) => matches(doc, filter)).forEach((doc) => update(doc, change)),
                bulkWrite: async (operations) =>
                    operations.forEach(({ updateOne }) =>
                        update(
                            docs.find((doc) => matches(doc, updateOne.filter)),
                            updateOne.update
                        )
                    ),
            };
        },
    };
}

async function runAll(db) {
    for (const file of fs.readdirSync(migrationsDir).sort()) {
        await require(path.join(migrationsDir, file)).up(db);
    }
}

test('running every migration on a live database keeps plans, services, phones and schedules', async () => {
    const user = {
        _id: 'u1',
        allow: ['SFU'],
        resetPasswordToken: 'pending',
        resetPasswordExpires: new Date('2027-01-02T10:00:00Z'),
        subscriptionType: 'lifetime',
        subscriptionStatus: 'active',
        subscriptionExpiresAt: null,
        stripeCustomerId: 'cus_1',
        stripeSubscriptionId: 'sub_1',
    };
    const room = {
        _id: 'r1',
        room: 'daily',
        phone: '+14845691464',
        date: '2026-10-25',
        time: '02:30',
        timezone: 'Europe/Rome',
        // The second 02:30 of the night the clocks go back: recalculating it would move the meeting by one hour.
        startAt: new Date('2026-10-25T01:30:00Z'),
        calendarUid: 'uid-1',
    };
    const data = { users: [{ ...user }], rooms: [{ ...room }] };

    await runAll(createDb(data));

    assert.deepEqual({ ...data.users[0], ...user }, data.users[0]);
    assert.deepEqual({ ...data.rooms[0], ...room }, data.rooms[0]);
});

test('migrations fill in the fields missing from old users and rooms', async () => {
    const data = {
        users: [{ _id: 'u1' }],
        rooms: [{ _id: 'r1', room: 'daily', date: '2026-01-10', time: '10:00' }],
    };

    await runAll(createDb(data));

    assert.deepEqual(data.users[0].allow, ['ALL']);
    assert.equal(data.users[0].subscriptionType, null);
    assert.equal(data.users[0].subscriptionStatus, null);
    assert.equal(data.rooms[0].phone, '[prefix][number]');
    assert.equal(data.rooms[0].timezone, 'UTC');
    assert.deepEqual(data.rooms[0].startAt, new Date('2026-01-10T10:00:00Z'));
});
