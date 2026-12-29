'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

process.env.JWT_KEY = process.env.JWT_KEY || 'session-token-test';
process.env.JWT_EXP = process.env.JWT_EXP || '2h';

const utils = require('../backend/common/utils');
const User = require('../backend/models/users');
const { createSessionToken, isSessionRevoked, revokeAllSessions } = require('../backend/common/loginSession');
const { resolveTokenUser } = require('../backend/middleware/auth');

const account = { _id: '6a4377500000000000000001', email: 'user@example.com', username: 'user' };

test('confirmation links and sessions cannot replace each other', async (t) => {
    t.mock.method(User, 'findOne', () => assert.fail('a confirmation token must not reach the account lookup'));
    const { confirmation, session } = utils.TOKEN_PURPOSE;
    const link = utils.tokenEncode({ ...account, password: 'Test@123', purpose: confirmation });
    const login = createSessionToken(account, 'Test@123');

    await assert.rejects(resolveTokenUser(link), { name: 'JsonWebTokenError' });
    assert.throws(() => utils.tokenDecode(login, confirmation), { name: 'JsonWebTokenError' });
    assert.equal(utils.tokenDecode(link, confirmation).email, account.email);
    assert.equal(utils.tokenDecode(login, session).userId, account._id);
});

test('signing out everywhere ends earlier sessions but not new ones', () => {
    const user = { ...account };
    const before = utils.tokenDecode(createSessionToken(user, 'Test@123'));
    revokeAllSessions(user);
    const after = utils.tokenDecode(createSessionToken(user, 'Test@123'));

    assert.equal(isSessionRevoked(user, before), true);
    assert.equal(isSessionRevoked(user, after), false);
});
