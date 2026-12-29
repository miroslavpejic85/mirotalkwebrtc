'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const dotenv = require('dotenv');
const { findUnsafeSecrets, hasDefaultMongoPassword } = require('../backend/common/secrets');

test('every default secret of .env.template is refused', () => {
    const template = dotenv.parse(fs.readFileSync(path.join(__dirname, '../.env.template')));

    assert.deepEqual(findUnsafeSecrets(template), ['JWT_KEY', 'API_SECRET_KEY', 'ADMIN_PASSWORD']);
    assert.ok(findUnsafeSecrets({ ...template, OIDC_ENABLED: 'true' }).includes('SESSION_SECRET'));
    assert.equal(hasDefaultMongoPassword(template), true);
});

test('missing secrets are refused and private ones accepted', () => {
    const env = { JWT_KEY: 'a', API_SECRET_KEY: 'b', ADMIN_PASSWORD: 'c' };

    assert.deepEqual(findUnsafeSecrets(env), []);
    assert.deepEqual(findUnsafeSecrets({ ...env, JWT_KEY: ' ' }), ['JWT_KEY']);
});
