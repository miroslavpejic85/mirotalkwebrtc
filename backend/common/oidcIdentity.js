'use strict';

const REQUIRE_EMAIL_VERIFIED = process.env.OIDC_REQUIRE_EMAIL_VERIFIED !== 'false';

const EMAIL_NOT_VERIFIED_RESPONSE = {
    code: 'OIDC_EMAIL_NOT_VERIFIED',
    message: 'Your identity provider has not verified your email address. Verify it there and sign in again.',
};

// Accounts are matched by email, so an address the provider did not verify could belong to someone else.
function getVerifiedEmail(oidcUser) {
    const { email, email_verified: verified } = oidcUser || {};
    if (typeof email !== 'string' || !email) return null;
    if (verified === true || verified === 'true') return email;
    return verified === undefined && !REQUIRE_EMAIL_VERIFIED ? email : null;
}

module.exports = { getVerifiedEmail, EMAIL_NOT_VERIFIED_RESPONSE };
