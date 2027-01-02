'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const dotenv = require('dotenv');
const { findUnsafeSecrets, hasDefaultMongoPassword } = require('../backend/common/secrets');

test('the public default values of older .env.template files are still refused', () => {
    const oldDefaults = {
        JWT_KEY: 'mirotalkweb_jwt_secret',
        API_SECRET_KEY: 'mirotalkweb_default_secret',
        ADMIN_PASSWORD: 'adminPassword',
        SESSION_SECRET: 'mirotalk-webrtc-oidc-secret',
    };
    assert.deepEqual(findUnsafeSecrets({ ...oldDefaults, OIDC_ENABLED: 'true' }), Object.keys(oldDefaults));
});

test('.env.template cannot be used without setting its secrets', () => {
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
