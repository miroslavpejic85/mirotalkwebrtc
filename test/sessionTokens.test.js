'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

process.env.JWT_KEY = process.env.JWT_KEY || 'session-token-test';
process.env.JWT_EXP = process.env.JWT_EXP || '2h';

const utils = require('../backend/common/utils');
const User = require('../backend/models/users');
const { createSessionToken, isSessionRevoked, revokeAllSessions } = require('../backend/common/loginSession');
const { resolveTokenUser } = require('../backend/middleware/auth');
const { createSfuPass, isValidSfuPass } = require('../backend/common/sfuPass');

const account = { _id: '6a4377500000000000000001', email: 'user@example.com', username: 'user' };

test('confirmation links and sessions cannot replace each other', async (t) => {
    t.mock.method(User, 'findOne', () => assert.fail('a confirmation token must not reach the account lookup'));
    const { confirmation, session } = utils.TOKEN_PURPOSE;
    const link = utils.tokenEncode({ ...account, purpose: confirmation });
    const login = createSessionToken(account);

    await assert.rejects(resolveTokenUser(link), { name: 'JsonWebTokenError' });
    assert.throws(() => utils.tokenDecode(login, confirmation), { name: 'JsonWebTokenError' });
    assert.equal(utils.tokenDecode(link, confirmation).email, account.email);
    assert.equal(utils.tokenDecode(login, session).userId, account._id);
});

test('signing out everywhere ends earlier sessions but not new ones', () => {
    const user = { ...account };
    const before = utils.tokenDecode(createSessionToken(user));
    revokeAllSessions(user);
    const after = utils.tokenDecode(createSessionToken(user));

    assert.equal(isSessionRevoked(user, before), true);
    assert.equal(isSessionRevoked(user, after), false);
});

test('tokens never contain the password, even if one is passed', () => {
    for (const purpose of Object.values(utils.TOKEN_PURPOSE)) {
        const token = utils.tokenEncode({ ...account, password: 'Test@123', purpose });
        assert.ok(!JSON.stringify(utils.tokenDecode(token, purpose)).includes('Test@123'));
    }
});

test('sessions of older versions keep working without exposing their password', async (t) => {
    t.mock.method(User, 'findOne', () => ({ select: async () => ({ ...account, sessionVersion: 0 }) }));
    t.mock.method(utils, 'tokenDecode', () => ({ ...account, userId: account._id, password: 'Test@123' }));

    const { decoded, dbUser } = await resolveTokenUser('older-token');

    assert.equal(dbUser.email, account.email);
    assert.equal('password' in decoded, false);
});

test('the SFU pass works only for its user, until it expires or the password changes', (t) => {
    const user = { ...account, sessionVersion: 1 };
    const pass = createSfuPass(user);

    assert.ok(pass.length <= 36, 'MiroTalk SFU refuses longer passwords');
    assert.equal(isValidSfuPass(user, pass), true);
    assert.equal(isValidSfuPass({ ...user, _id: '6a4377500000000000000002' }, pass), false);
    assert.equal(isValidSfuPass({ ...user, sessionVersion: 2 }, pass), false);

    const [prefix, expires, signature] = pass.match(/^(sfu)_([^_]+)_(.+)$/).slice(1);
    const later = (parseInt(expires, 36) + 3600).toString(36);
    assert.equal(isValidSfuPass(user, `${prefix}_${later}_${signature}`), false);
    for (const value of ['', undefined, 'Test@123', 'sfu_', {}]) assert.equal(isValidSfuPass(user, value), false);

    t.mock.timers.enable({ apis: ['Date'], now: (parseInt(expires, 36) + 1) * 1000 });
    assert.equal(isValidSfuPass(user, pass), false);
});
