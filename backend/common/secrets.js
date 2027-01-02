'use strict';

// Values published in the .env.template of older versions: anyone can use them to forge sessions or sign in as admin.
const PUBLIC_DEFAULTS = {
    JWT_KEY: ['mirotalkweb_jwt_secret'],
    API_SECRET_KEY: ['mirotalkweb_default_secret'],
    ADMIN_PASSWORD: ['adminPassword'],
    SESSION_SECRET: ['mirotalk-webrtc-oidc-secret'],
};
const DEFAULT_MONGO_PASSWORD = 'rootpassword';

// Names of the required secrets that are empty or still have their public default value.
function findUnsafeSecrets(env = process.env) {
    return Object.keys(PUBLIC_DEFAULTS).filter((name) => {
        if (name === 'SESSION_SECRET' && env.OIDC_ENABLED !== 'true') return false;
        const value = String(env[name] || '').trim();
        return !value || PUBLIC_DEFAULTS[name].includes(value);
    });
}

function hasDefaultMongoPassword(env = process.env) {
    return String(env.MONGO_URL || '').includes(`:${DEFAULT_MONGO_PASSWORD}@`);
}

module.exports = { findUnsafeSecrets, hasDefaultMongoPassword };
