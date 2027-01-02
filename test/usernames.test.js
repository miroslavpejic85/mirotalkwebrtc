'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const User = require('../backend/models/users');
const { getUsernameError, findUserByEmailOrUsername } = require('../backend/common/usernames');

function mockUsers(t, users) {
    const find = (query) =>
        users.filter(
            (user) =>
                (query.email === undefined || user.email === query.email) &&
                (query.username === undefined || user.username === query.username) &&
                (query._id === undefined || user._id !== query._id.$ne)
        );
    t.mock.method(User, 'findOne', (query) => {
        const result = Promise.resolve(find(query)[0] || null);
        const chain = { collation: () => chain, select: () => chain, lean: () => result };
        return Object.assign(result, chain);
    });
    t.mock.method(User, 'find', (query) => ({ limit: async (count) => find(query).slice(0, count) }));
}

function setEnv(t, values) {
    for (const [name, value] of Object.entries(values)) {
        const previous = process.env[name];
        t.after(() => (previous === undefined ? delete process.env[name] : (process.env[name] = previous)));
        process.env[name] = value;
    }
}

test('a shared username belongs to nobody, while each email still works', async (t) => {
    const older = { _id: '1', email: 'attacker@example.com', username: 'carol' };
    const carol = { _id: '2', email: 'carol@example.com', username: 'carol' };
    const bob = { _id: '3', email: 'bob@example.com', username: 'bob' };
    mockUsers(t, [older, carol, bob]);

    assert.equal(await findUserByEmailOrUsername('carol', 'carol'), null);
    assert.equal(await findUserByEmailOrUsername('carol@example.com', 'carol@example.com'), carol);
    assert.equal(await findUserByEmailOrUsername('bob', 'bob'), bob);
    assert.equal(await findUserByEmailOrUsername('bob'), bob);
    assert.equal(await findUserByEmailOrUsername('', ''), null);
});

test('a username that is an email address counts only for the owner of that email', async (t) => {
    const attacker = { _id: '1', email: 'attacker@example.com', username: 'ceo@example.com' };
    const owner = { _id: '2', email: 'dan@example.com', username: 'Dan@example.com' };
    mockUsers(t, [attacker, owner]);

    assert.equal(await findUserByEmailOrUsername('ceo@example.com', 'ceo@example.com'), null);
    assert.equal(await findUserByEmailOrUsername('Dan@example.com', 'Dan@example.com'), owner);
});

test('new usernames must be free and not the email of someone else', async (t) => {
    setEnv(t, { ADMIN_USERNAME: 'boss', ADMIN_EMAIL: 'admin@example.com', USER_DEMO_MODE: 'false' });
    mockUsers(t, [{ _id: '1', email: 'carol@example.com', username: 'carol' }]);
    const code = async (...args) => (await getUsernameError(...args))?.code;

    assert.equal(await code('carol', 'new@example.com'), 'USERNAME_EXISTS');
    assert.equal(await code('carol', 'carol@example.com', '1'), undefined);
    assert.equal(await code('dave', 'new@example.com'), undefined);
    assert.equal(await code('ceo@example.com', 'new@example.com'), 'USERNAME_IS_EMAIL');
    assert.equal(await code('New@example.com', 'new@example.com'), undefined);
    assert.equal(await code(' Boss', 'new@example.com'), 'USERNAME_EXISTS');
    assert.equal(await code('boss', 'admin@example.com'), undefined);
});
