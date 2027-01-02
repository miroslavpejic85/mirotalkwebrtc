'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const CONTROLLER_PATH = path.resolve(__dirname, '../backend/controllers/users.js');
const USER_PATH = path.resolve(__dirname, '../backend/models/users.js');
const ROOM_PATH = path.resolve(__dirname, '../backend/models/room.js');
const BOOKING_PATH = path.resolve(__dirname, '../backend/models/booking.js');
const BOOKING_PROFILE_PATH = path.resolve(__dirname, '../backend/models/bookingProfile.js');
const EVENT_TYPE_PATH = path.resolve(__dirname, '../backend/models/eventType.js');
const EVENT_PATH = path.resolve(__dirname, '../backend/models/event.js');
const EVENT_REGISTRATION_PATH = path.resolve(__dirname, '../backend/models/eventRegistration.js');
const EMAIL_INVITATION_PATH = path.resolve(__dirname, '../backend/models/emailInvitation.js');
const NODEMAILER_PATH = path.resolve(__dirname, '../backend/lib/nodemailer.js');
const STRIPE_PATH = path.resolve(__dirname, '../backend/lib/stripe.js');
const WEBHOOKS_PATH = path.resolve(__dirname, '../backend/lib/webhooks.js');
const CALENDAR_SYNC_PATH = path.resolve(__dirname, '../backend/lib/calendarSync.js');
const TWO_FACTOR_CONTROLLER_PATH = path.resolve(__dirname, '../backend/controllers/twoFactor.js');
const LOGIN_SESSION_PATH = path.resolve(__dirname, '../backend/common/loginSession.js');
const UTILS_PATH = path.resolve(__dirname, '../backend/common/utils.js');
const LOGS_PATH = path.resolve(__dirname, '../backend/common/logs.js');
const USERNAMES_PATH = path.resolve(__dirname, '../backend/common/usernames.js');
const RATE_LIMITER_PATH = path.resolve(__dirname, '../backend/middleware/rateLimiter.js');
const AUTH_COOKIE_PATH = path.resolve(__dirname, '../backend/common/authCookie.js');
const BCRYPT_PATH = require.resolve('bcryptjs');

const config = require('../backend/config');

function loadController(overrides = {}) {
    const previousSaasEnabled = config.SAAS.enabled;
    config.SAAS.enabled = overrides.saasEnabled || false;
    const createdUsers = [];
    const previousRegistrationMode = process.env.USER_REGISTRATION_MODE;
    process.env.USER_REGISTRATION_MODE = String(overrides.userRegistrationMode ?? true);

    function User(data) {
        Object.assign(this, data);
        createdUsers.push(this);
    }
    User.findOne = overrides.userFindOne || (async () => null);
    User.find = overrides.userFind || (async () => []);
    User.findById = overrides.userFindById || (async () => null);
    User.findByIdAndUpdate = overrides.userFindByIdAndUpdate || (async () => null);
    User.findByIdAndDelete = overrides.userFindByIdAndDelete || (async () => null);
    User.deleteMany = overrides.userDeleteMany || (async () => ({ deletedCount: 0 }));
    User.insertMany = overrides.userInsertMany || (async (docs) => docs);
    User.prototype.save = async function () {
        this._id = 'user_new';
        return this;
    };
    User.prototype.toObject = function () {
        return { ...this };
    };

    class Logs {
        debug() {}
        info() {}
        error() {}
    }

    const Room = overrides.Room || { deleteMany: async () => ({ deletedCount: 0 }) };
    const Booking = overrides.Booking || { deleteMany: async () => ({ deletedCount: 0 }) };
    const BookingProfile = overrides.BookingProfile || { deleteMany: async () => ({ deletedCount: 0 }) };
    const EventType = overrides.EventType || { deleteMany: async () => ({ deletedCount: 0 }) };
    const Event = overrides.Event || { deleteMany: async () => ({ deletedCount: 0 }) };
    const EventRegistration = overrides.EventRegistration || { deleteMany: async () => ({ deletedCount: 0 }) };
    const EmailInvitation = overrides.EmailInvitation || { deleteMany: async () => ({ deletedCount: 0 }) };

    const replacements = new Map([
        [USER_PATH, User],
        [ROOM_PATH, Room],
        [BOOKING_PATH, Booking],
        [BOOKING_PROFILE_PATH, BookingProfile],
        [EVENT_TYPE_PATH, EventType],
        [EVENT_PATH, Event],
        [EVENT_REGISTRATION_PATH, EventRegistration],
        [EMAIL_INVITATION_PATH, EmailInvitation],
        [NODEMAILER_PATH, overrides.nodemailer || { getUpgradeMessage: () => '' }],
        [CALENDAR_SYNC_PATH, overrides.calendarSync || { removeUserConnections: async () => 0 }],
        [WEBHOOKS_PATH, overrides.webhooks || { removeUserWebhooks: async () => {} }],
        [TWO_FACTOR_CONTROLLER_PATH, { loginGate: overrides.loginGate || (async () => null) }],
        [
            STRIPE_PATH,
            overrides.stripeLib || {
                cleanupUserBilling: async () => {},
                isEnabled: () => true,
                getSubscriptionDashboardUrl: async (id) =>
                    `https://dashboard.stripe.com/acct_test/test/subscriptions/${encodeURIComponent(id)}`,
            },
        ],
        [
            UTILS_PATH,
            {
                isAdmin: overrides.isAdmin || (async () => false),
                isEnvAdmin: overrides.isEnvAdmin || (() => false),
                tokenEncode: overrides.tokenEncode || (() => 'token'),
                tokenDecode: overrides.tokenDecode || (() => null),
                TOKEN_PURPOSE: { session: 'session', confirmation: 'confirmation' },
                isValidEmail: (email) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || 'invalid',
            },
        ],
        [LOGS_PATH, Logs],
        [
            USERNAMES_PATH,
            {
                getUsernameError: overrides.getUsernameError || (async () => null),
                findUserByEmailOrUsername: async (email, username) => User.findOne({ email, username }),
            },
        ],
        [
            RATE_LIMITER_PATH,
            { registrationLimiter: overrides.registrationLimiter || (async (req, res, next) => next()) },
        ],
        [AUTH_COOKIE_PATH, { setAuthCookie: overrides.setAuthCookie || (() => {}) }],
        [BCRYPT_PATH, overrides.bcrypt || { hash: async () => 'hashed-password', compare: async () => false }],
    ]);
    const previous = new Map();

    for (const [modulePath, exports] of replacements) {
        previous.set(modulePath, require.cache[modulePath]);
        require.cache[modulePath] = { id: modulePath, filename: modulePath, loaded: true, exports };
    }

    // Reloaded so it binds to the mocked utils/authCookie above.
    delete require.cache[LOGIN_SESSION_PATH];
    delete require.cache[CONTROLLER_PATH];
    const controller = require(CONTROLLER_PATH);

    return {
        controller,
        createdUsers,
        cleanup() {
            delete require.cache[CONTROLLER_PATH];
            delete require.cache[LOGIN_SESSION_PATH];
            config.SAAS.enabled = previousSaasEnabled;
            if (previousRegistrationMode === undefined) delete process.env.USER_REGISTRATION_MODE;
            else process.env.USER_REGISTRATION_MODE = previousRegistrationMode;
            for (const [modulePath, cached] of previous) {
                if (cached) require.cache[modulePath] = cached;
                else delete require.cache[modulePath];
            }
        },
    };
}

function createResponse() {
    return {
        statusCode: 200,
        body: undefined,
        status(code) {
            this.statusCode = code;
            return this;
        },
        json(body) {
            this.body = body;
            return this;
        },
        send(body) {
            this.body = body;
            return this;
        },
        redirect(location) {
            this.redirectUrl = location;
            return this;
        },
    };
}

function createRequest(overrides = {}) {
    return {
        body: {
            email: 'new@example.com',
            username: 'new-user',
            password: 'SecurePassword123!',
            legalConsent: true,
            legalVersion: '2026-09-18',
            ...overrides,
        },
    };
}

test('userAdminCreate grants Lifetime access without Stripe', async (t) => {
    const harness = loadController();
    t.after(harness.cleanup);
    const res = createResponse();

    await harness.controller.userAdminCreate(
        createRequest({ subscriptionType: 'lifetime', allow: ['P2P'], allowedRooms: ['team-room'] }),
        res
    );

    assert.equal(res.statusCode, 201);
    assert.equal(harness.createdUsers[0].subscriptionType, 'lifetime');
    assert.equal(harness.createdUsers[0].subscriptionStatus, 'active');
    assert.equal(harness.createdUsers[0].subscriptionExpiresAt, null);
    assert.deepEqual(harness.createdUsers[0].allow, ['P2P']);
    assert.deepEqual(harness.createdUsers[0].allowedRooms, ['team-room']);
});

test('userAdminCreate requires a future expiry for recurring access', async (t) => {
    const harness = loadController();
    t.after(harness.cleanup);
    const res = createResponse();

    await harness.controller.userAdminCreate(
        createRequest({ subscriptionType: 'monthly', subscriptionExpiresAt: '2020-01-01T23:59:59.999Z' }),
        res
    );

    assert.equal(res.statusCode, 400);
    assert.equal(res.body.message, 'A future expiry date is required for recurring plans');
    assert.equal(harness.createdUsers.length, 0);
});

test('userAdminCreate grants recurring access until its future expiry', async (t) => {
    const harness = loadController();
    t.after(harness.cleanup);
    const res = createResponse();
    const futureExpiry = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();

    await harness.controller.userAdminCreate(
        createRequest({ subscriptionType: 'yearly', subscriptionExpiresAt: futureExpiry }),
        res
    );

    assert.equal(res.statusCode, 201);
    assert.equal(harness.createdUsers[0].subscriptionType, 'yearly');
    assert.equal(harness.createdUsers[0].subscriptionStatus, 'active');
    assert.equal(harness.createdUsers[0].subscriptionExpiresAt.toISOString(), futureExpiry);
});

test('userAdminCreate defaults to no subscription', async (t) => {
    const harness = loadController();
    t.after(harness.cleanup);
    const res = createResponse();

    await harness.controller.userAdminCreate(createRequest(), res);

    assert.equal(res.statusCode, 201);
    assert.equal(harness.createdUsers[0].subscriptionType, null);
    assert.equal(harness.createdUsers[0].subscriptionStatus, null);
    assert.equal(harness.createdUsers[0].subscriptionExpiresAt, null);
});

test('userCreate requires the current legal consent version', async (t) => {
    const harness = loadController({ userRegistrationMode: true });
    t.after(harness.cleanup);
    const res = createResponse();

    await harness.controller.userCreate(createRequest({ legalConsent: false }), res);

    assert.equal(res.statusCode, 400);
    assert.equal(res.body.message, 'Current Terms of Service and Privacy Policy must be accepted');
    assert.equal(harness.createdUsers.length, 0);
});

test('userCreate persists server-timestamped legal consent', async (t) => {
    const harness = loadController({ userRegistrationMode: true });
    t.after(harness.cleanup);
    const res = createResponse();

    await harness.controller.userCreate(createRequest(), res);

    assert.equal(res.statusCode, 201);
    assert.equal(harness.createdUsers[0].termsVersion, '2026-09-18');
    assert.equal(harness.createdUsers[0].privacyPolicyVersion, '2026-09-18');
    assert.ok(harness.createdUsers[0].termsAcceptedAt instanceof Date);
});

test('userCreate returns a clear pending state when email confirmation is required', async (t) => {
    let confirmation;
    const harness = loadController({
        userRegistrationMode: true,
        nodemailer: {
            EMAIL_VERIFICATION: true,
            sendConfirmationEmail(username, email, code) {
                confirmation = { username, email, code };
            },
        },
    });
    t.after(harness.cleanup);
    const res = createResponse();

    await harness.controller.userCreate(createRequest(), res);

    assert.equal(res.statusCode, 201);
    assert.deepEqual(res.body, {
        pending: true,
        message: 'Check your inbox to confirm your account.',
    });
    assert.deepEqual(confirmation, {
        username: 'new-user',
        email: 'new@example.com',
        code: '?token=token',
    });
});

test('userResendConfirmation sends a fresh confirmation link', async (t) => {
    let confirmation;
    const harness = loadController({
        userRegistrationMode: true,
        nodemailer: {
            EMAIL_VERIFICATION: true,
            async sendConfirmationEmail(username, email, code) {
                confirmation = { username, email, code };
            },
        },
    });
    t.after(harness.cleanup);
    const res = createResponse();

    await harness.controller.userResendConfirmation(createRequest(), res);

    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, {
        pending: true,
        message: 'A new confirmation link has been sent.',
    });
    assert.deepEqual(confirmation, {
        username: 'new-user',
        email: 'new@example.com',
        code: '?token=token',
    });
});

test('userResendConfirmation directs confirmed users to sign in', async (t) => {
    let emailSent = false;
    const harness = loadController({
        userRegistrationMode: true,
        userFindOne: async () => ({ _id: 'existing-user' }),
        nodemailer: {
            EMAIL_VERIFICATION: true,
            async sendConfirmationEmail() {
                emailSent = true;
            },
        },
    });
    t.after(harness.cleanup);
    const res = createResponse();

    await harness.controller.userResendConfirmation(createRequest(), res);

    assert.equal(res.statusCode, 409);
    assert.deepEqual(res.body, {
        confirmed: true,
        message: 'This account is already confirmed.',
    });
    assert.equal(emailSent, false);
});

test('userConfirmation redirects expired links to recovery guidance', async (t) => {
    const tokenError = new Error('expired');
    tokenError.name = 'TokenExpiredError';
    const harness = loadController({
        tokenDecode() {
            throw tokenError;
        },
    });
    t.after(harness.cleanup);
    const res = createResponse();

    await harness.controller.userConfirmation({ query: { token: 'expired-token' } }, res);

    assert.equal(res.redirectUrl, '/confirmation?status=expired');
});

test('userConfirmation redirects malformed links to invalid guidance', async (t) => {
    const harness = loadController({ tokenDecode: () => null });
    t.after(harness.cleanup);
    const res = createResponse();

    await harness.controller.userConfirmation({ query: { token: 'invalid-token' } }, res);

    assert.equal(res.redirectUrl, '/confirmation?status=invalid');
});

test('userCreate is rejected when registration is disabled', async (t) => {
    const harness = loadController({ userRegistrationMode: false });
    t.after(harness.cleanup);
    const res = createResponse();

    await harness.controller.userCreate(createRequest(), res);

    assert.equal(res.statusCode, 403);
    assert.equal(res.body.code, 'REGISTRATION_DISABLED');
    assert.equal(harness.createdUsers.length, 0);
});

test('userCreate reports an already registered email without creating or emailing', async (t) => {
    let emailSent = false;
    const harness = loadController({
        userRegistrationMode: true,
        userFindOne: async (identity) => {
            assert.deepEqual(identity, { email: 'new@example.com' });
            return { _id: 'existing-user', username: 'someone-else' };
        },
        nodemailer: {
            EMAIL_VERIFICATION: true,
            async sendConfirmationEmail() {
                emailSent = true;
            },
        },
    });
    t.after(harness.cleanup);
    const res = createResponse();

    await harness.controller.userCreate(createRequest(), res);

    assert.equal(res.statusCode, 409);
    assert.equal(res.body.code, 'EMAIL_EXISTS');
    assert.equal(emailSent, false);
    assert.equal(harness.createdUsers.length, 0);
});

test('userCreate signs the new user in when email verification is off', async (t) => {
    let cookieToken;
    const harness = loadController({
        userRegistrationMode: true,
        tokenEncode: (identity) => `session-for-${identity.userId}`,
        setAuthCookie: (res, token) => {
            cookieToken = token;
        },
    });
    t.after(harness.cleanup);
    const res = createResponse();

    await harness.controller.userCreate(createRequest(), res);

    assert.equal(res.statusCode, 201);
    assert.equal(cookieToken, 'session-for-user_new');
    assert.equal(res.body.token, 'session-for-user_new');
    assert.equal(res.body.password, undefined);
});

for (const [plan, expectedCode] of [
    ['yearly', '?token=token&plan=yearly'],
    ['bogus', '?token=token'],
]) {
    test(`userCreate carries a valid chosen plan in the confirmation link (${plan})`, async (t) => {
        let code;
        const harness = loadController({
            userRegistrationMode: true,
            nodemailer: {
                EMAIL_VERIFICATION: true,
                async sendConfirmationEmail(username, email, confirmationCode) {
                    code = confirmationCode;
                },
            },
        });
        t.after(harness.cleanup);

        await harness.controller.userCreate(createRequest({ plan }), createResponse());

        assert.equal(code, expectedCode);
    });
}

test('userConfirmation creates the account, signs it in and keeps the chosen plan', async (t) => {
    let cookieToken;
    const harness = loadController({
        tokenDecode: () => ({ email: 'new@example.com', username: 'new-user', password: 'SecurePassword123!' }),
        tokenEncode: (identity) => `session-for-${identity.userId}`,
        setAuthCookie: (res, token) => {
            cookieToken = token;
        },
        nodemailer: { EMAIL_VERIFICATION: false, getUpgradeMessage: () => '' },
    });
    t.after(harness.cleanup);
    const res = createResponse();

    await harness.controller.userConfirmation({ query: { token: 'confirmation-token', plan: 'lifetime' } }, res);

    assert.equal(harness.createdUsers.length, 1);
    assert.equal(harness.createdUsers[0].password, 'hashed-password');
    assert.equal(cookieToken, 'session-for-user_new');
    assert.equal(res.redirectUrl, '/confirmation?status=success&plan=lifetime');
});

for (const { name, saasEnabled, admin = false, plan, redirectUrl, choosePlan } of [
    {
        name: 'SaaS user without a plan',
        saasEnabled: true,
        redirectUrl: '/confirmation?status=success&next=plan',
        choosePlan: true,
    },
    {
        name: 'SaaS user with a chosen plan',
        saasEnabled: true,
        plan: 'yearly',
        redirectUrl: '/confirmation?status=success&plan=yearly&next=plan',
        choosePlan: true,
    },
    {
        name: 'SaaS admin',
        saasEnabled: true,
        admin: true,
        redirectUrl: '/confirmation?status=success',
        choosePlan: false,
    },
    { name: 'self-hosted user', saasEnabled: false, redirectUrl: '/confirmation?status=success', choosePlan: false },
]) {
    test(`userConfirmation points to the right next step (${name})`, async (t) => {
        let emailOptions;
        const harness = loadController({
            saasEnabled,
            isEnvAdmin: () => admin,
            tokenDecode: () => ({ email: 'new@example.com', username: 'new-user', password: 'SecurePassword123!' }),
            nodemailer: {
                EMAIL_VERIFICATION: true,
                getUpgradeMessage: () => '',
                sendConfirmationOkEmail(username, email, options) {
                    emailOptions = options;
                },
            },
        });
        t.after(harness.cleanup);
        const res = createResponse();

        await harness.controller.userConfirmation({ query: { token: 'confirmation-token', plan } }, res);

        assert.equal(res.redirectUrl, redirectUrl);
        assert.deepEqual(emailOptions, { choosePlan, plan: plan || null });
    });
}

test('userConfirmation cannot create an account while registration is disabled', async (t) => {
    const harness = loadController({
        userRegistrationMode: false,
        tokenDecode: () => ({ email: 'new@example.com', username: 'new-user', password: 'SecurePassword123!' }),
    });
    t.after(harness.cleanup);
    const res = createResponse();

    await harness.controller.userConfirmation({ query: { token: 'confirmation-token' } }, res);

    assert.equal(res.redirectUrl, '/confirmation?status=invalid');
    assert.equal(harness.createdUsers.length, 0);
});

function updateHarness({ email, isAdmin = false }) {
    const updates = [];
    const harness = loadController({
        isAdmin: async () => isAdmin,
        userFindById: () => ({ select: () => ({ lean: async () => ({ email }) }) }),
        userFindByIdAndUpdate: async (id, update) => {
            updates.push(update);
            return { _id: id, email, password: 'hash', token: 'jwt', resetPasswordToken: 'reset', sessionVersion: 1 };
        },
    });
    return { ...harness, updates };
}

for (const isAdmin of [false, true]) {
    test(`userUpdate refuses to change your own password without the current one (admin: ${isAdmin})`, async (t) => {
        const harness = updateHarness({ email: 'user@example.com', isAdmin });
        t.after(harness.cleanup);
        const res = createResponse();

        await harness.controller.userUpdate(
            { params: { id: 'user_1' }, user: { email: 'user@example.com' }, body: { password: 'NewPass@123' } },
            res
        );

        assert.equal(res.statusCode, 400);
        assert.equal(res.body.code, 'USE_PASSWORD_CHANGE');
        assert.equal(harness.updates.length, 0);
    });
}

test('userUpdate by an admin signs the user out and returns no credentials', async (t) => {
    const harness = updateHarness({ email: 'user@example.com', isAdmin: true });
    t.after(harness.cleanup);
    const res = createResponse();

    await harness.controller.userUpdate(
        { params: { id: 'user_1' }, user: { email: 'admin@example.com' }, body: { password: 'NewPass@123' } },
        res
    );

    assert.deepEqual(harness.updates[0].$inc, { sessionVersion: 1 });
    assert.deepEqual(harness.updates[0].$unset, { resetPasswordToken: 1, resetPasswordExpires: 1 });
    assert.deepEqual(res.body, { _id: 'user_1', email: 'user@example.com' });
});

test('userConfirmation does not sign in again for an already confirmed email', async (t) => {
    let cookieSet = false;
    const harness = loadController({
        tokenDecode: () => ({ email: 'new@example.com', username: 'other-name', password: 'SecurePassword123!' }),
        userFindOne: async () => ({ _id: 'existing-user' }),
        setAuthCookie: () => {
            cookieSet = true;
        },
    });
    t.after(harness.cleanup);
    const res = createResponse();

    await harness.controller.userConfirmation({ query: { token: 'confirmation-token', plan: 'yearly' } }, res);

    assert.equal(cookieSet, false);
    assert.equal(harness.createdUsers.length, 0);
    assert.equal(res.redirectUrl, '/confirmation?status=already&plan=yearly');
});

test('sendInvitation creates a hashed one-time password setup token', async (t) => {
    const previousServerUrl = process.env.SERVER_URL;
    process.env.SERVER_URL = 'https://meet.example.com';
    const user = {
        async save() {},
    };
    let invitation;
    const harness = loadController({
        userFindOne: async () => user,
        nodemailer: {
            async sendInvitationEmail(username, email, setupUrl) {
                invitation = { username, email, setupUrl };
            },
        },
    });
    t.after(() => {
        harness.cleanup();
        if (previousServerUrl === undefined) delete process.env.SERVER_URL;
        else process.env.SERVER_URL = previousServerUrl;
    });
    const res = createResponse();

    await harness.controller.sendInvitation(
        { body: { username: 'new-user', email: 'new@example.com', password: 'must-not-be-sent' } },
        res
    );

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.message, 'Secure account invitation sent successfully');
    assert.equal(user.resetPasswordToken.length, 64);
    assert.ok(user.resetPasswordExpires > Date.now());
    assert.equal(user.accountSetupPending, true);
    assert.match(invitation.setupUrl, /^https:\/\/meet\.example\.com\/password-reset\?token=/);
    assert.doesNotMatch(invitation.setupUrl, /must-not-be-sent/);
});

test('sendInvitation preserves the previous setup link when resend delivery fails', async (t) => {
    const previousExpiry = new Date(Date.now() + 1800000);
    const user = {
        resetPasswordToken: 'previous-token-hash',
        resetPasswordExpires: previousExpiry,
        accountSetupPending: true,
        async save() {},
    };
    const harness = loadController({
        userFindOne: async () => user,
        nodemailer: {
            async sendInvitationEmail() {
                throw new Error('SMTP unavailable');
            },
        },
    });
    t.after(harness.cleanup);
    const res = createResponse();

    await harness.controller.sendInvitation(createRequest(), res);

    assert.equal(res.statusCode, 400);
    assert.equal(res.body.message, 'Unable to send the account invitation');
    assert.equal(user.resetPasswordToken, 'previous-token-hash');
    assert.equal(user.resetPasswordExpires, previousExpiry);
    assert.equal(user.accountSetupPending, true);
});

test('userGetAll exposes invitation status without setup secrets', async (t) => {
    const previousStripeSecretKey = process.env.STRIPE_SECRET_KEY;
    process.env.STRIPE_SECRET_KEY = 'sk_test_example';
    t.after(() => {
        if (previousStripeSecretKey === undefined) delete process.env.STRIPE_SECRET_KEY;
        else process.env.STRIPE_SECRET_KEY = previousStripeSecretKey;
    });
    const users = [
        {
            _id: 'user_pending',
            email: 'pending@example.com',
            username: 'pending-user',
            accountSetupPending: true,
            stripeCustomerId: 'cus_private',
            stripeSubscriptionId: 'sub_private',
        },
        {
            _id: 'user_ready',
            email: 'ready@example.com',
            username: 'ready-user',
            accountSetupPending: false,
        },
    ];
    const userFind = () => {
        const query = {
            select() {
                return query;
            },
            sort() {
                return query;
            },
            async lean() {
                return users;
            },
        };
        return query;
    };
    const harness = loadController({ userFind });
    t.after(harness.cleanup);
    const res = createResponse();

    await harness.controller.userGetAll({}, res);

    assert.equal(res.body[0].invitationPending, true);
    assert.equal(res.body[1].invitationPending, false);
    assert.equal('accountSetupPending' in res.body[0], false);
    assert.equal('stripeCustomerId' in res.body[0], false);
    assert.equal('stripeSubscriptionId' in res.body[0], false);
    assert.equal(
        res.body[0].stripeSubscriptionDashboardUrl,
        'https://dashboard.stripe.com/acct_test/test/subscriptions/sub_private'
    );
    assert.equal(res.body[1].stripeSubscriptionDashboardUrl, null);
});

test('userGetAll preserves legacy Dashboard links when SaaS is disabled', async (t) => {
    const previousKey = process.env.STRIPE_SECRET_KEY;
    process.env.STRIPE_SECRET_KEY = 'sk_test_example';
    t.after(() => {
        if (previousKey === undefined) delete process.env.STRIPE_SECRET_KEY;
        else process.env.STRIPE_SECRET_KEY = previousKey;
    });
    const query = {
        select() {
            return this;
        },
        sort() {
            return this;
        },
        async lean() {
            return [{ stripeSubscriptionId: 'sub_legacy' }];
        },
    };
    const harness = loadController({
        userFind: () => query,
        stripeLib: { isEnabled: () => false },
    });
    t.after(harness.cleanup);
    const response = createResponse();
    await harness.controller.userGetAll({}, response);
    assert.equal(
        response.body[0].stripeSubscriptionDashboardUrl,
        'https://dashboard.stripe.com/test/subscriptions/sub_legacy'
    );
});

test('userGetAll surfaces a Stripe Dashboard account lookup failure', async (t) => {
    const query = {
        select() {
            return this;
        },
        sort() {
            return this;
        },
        async lean() {
            return [{ stripeSubscriptionId: 'sub_test' }];
        },
    };
    const harness = loadController({
        userFind: () => query,
        stripeLib: {
            isEnabled: () => true,
            getSubscriptionDashboardUrl: async () => {
                throw new Error('Stripe account lookup unavailable');
            },
        },
    });
    t.after(harness.cleanup);
    const response = createResponse();
    await harness.controller.userGetAll({}, response);
    assert.equal(response.statusCode, 400);
    assert.equal(response.body.message, 'Stripe account lookup unavailable');
});

test('userLogin persists consent when it auto-registers a new user', async (t) => {
    const harness = loadController({ userRegistrationMode: true });
    t.after(harness.cleanup);
    const res = createResponse();

    await harness.controller.userLogin(createRequest(), res);

    assert.equal(res.statusCode, 201);
    assert.equal(harness.createdUsers[0].termsVersion, '2026-09-18');
    assert.equal(harness.createdUsers[0].privacyPolicyVersion, '2026-09-18');
    assert.ok(harness.createdUsers[0].termsAcceptedAt instanceof Date);
});

test('userLogin rejects auto-registration without current legal consent', async (t) => {
    const harness = loadController({ userRegistrationMode: true });
    t.after(harness.cleanup);
    const res = createResponse();

    await harness.controller.userLogin(createRequest({ legalVersion: 'outdated' }), res);

    assert.equal(res.statusCode, 400);
    assert.equal(res.body.message, 'Current Terms of Service and Privacy Policy must be accepted');
    assert.equal(harness.createdUsers.length, 0);
});

test('userConfirmation still accepts links sent by older versions', async (t) => {
    const harness = loadController({
        tokenDecode: () => ({ email: 'new@example.com', username: 'new-user', password: 'SecurePassword123!' }),
        nodemailer: { EMAIL_VERIFICATION: false, getUpgradeMessage: () => '' },
        bcrypt: { hash: async (password) => `hash-of-${password}` },
    });
    t.after(harness.cleanup);

    await harness.controller.userConfirmation({ query: { token: 'older-link' } }, createResponse());

    assert.equal(harness.createdUsers[0].password, 'hash-of-SecurePassword123!');
});

test('userIsAuth accepts the SFU pass of that user and still checks passwords', async (t) => {
    const previous = { JWT_KEY: process.env.JWT_KEY, JWT_EXP: process.env.JWT_EXP };
    t.after(() => {
        for (const [name, value] of Object.entries(previous)) {
            if (value === undefined) delete process.env[name];
            else process.env[name] = value;
        }
    });
    Object.assign(process.env, { JWT_KEY: 'sfu-pass-test', JWT_EXP: '2h' });
    const { createSfuPass } = require('../backend/common/sfuPass');
    const user = { _id: 'user_1', email: 'new@example.com', active: true, password: 'hash' };
    const harness = loadController({
        userFindOne: async () => user,
        bcrypt: { compare: async (password) => password === 'Test@123' },
    });
    t.after(harness.cleanup);
    const check = async (password) => {
        const res = createResponse();
        await harness.controller.userIsAuth({ body: { email: user.email, username: user.email, password } }, res);
        await new Promise(setImmediate);
        return res.body.message;
    };

    assert.equal(await check(createSfuPass(user)), true);
    assert.equal(await check(createSfuPass({ ...user, _id: 'user_2' })), false);
    assert.equal(await check('Test@123'), true);
    assert.equal(await check('wrong'), false);
    user.active = false;
    assert.equal(await check(createSfuPass(user)), false);
});

test('a refused username never creates or changes an account', async (t) => {
    const refused = { code: 'USERNAME_EXISTS', message: 'in use' };
    let emailSent = false;
    let updated = false;
    const sendConfirmationEmail = async () => (emailSent = true);
    const harness = loadController({
        getUsernameError: async () => refused,
        nodemailer: { EMAIL_VERIFICATION: true, sendConfirmationEmail, getUpgradeMessage: () => '' },
        tokenDecode: () => ({ email: 'new@example.com', username: 'taken', passwordHash: 'hash' }),
        userFindById: () => ({
            select: () => ({ lean: async () => ({ _id: 'user_1', email: 'me@example.com', username: 'me' }) }),
        }),
        userFindByIdAndUpdate: async () => (updated = true),
    });
    t.after(harness.cleanup);

    for (const action of ['userCreate', 'userLogin', 'userResendConfirmation', 'userAdminCreate']) {
        const res = createResponse();
        await harness.controller[action](createRequest(), res);
        assert.equal(res.statusCode, 409, action);
        assert.equal(res.body.code, 'USERNAME_EXISTS', action);
    }
    const update = createResponse();
    const user = { email: 'me@example.com', username: 'me' };
    await harness.controller.userUpdate({ params: { id: 'user_1' }, user, body: { username: 'taken' } }, update);
    assert.equal(update.statusCode, 409);

    const confirmation = createResponse();
    await harness.controller.userConfirmation({ query: { token: 'link' } }, confirmation);
    assert.equal(confirmation.redirectUrl, '/confirmation?status=invalid');

    assert.equal(harness.createdUsers.length, 0);
    assert.equal(emailSent, false);
    assert.equal(updated, false);
});

test('a failed sign-in never tells if the account exists or is deactivated', async (t) => {
    const user = { _id: 'user_1', email: 'new@example.com', username: 'new-user', password: 'real-hash' };
    const signIn = async (account, password) => {
        const compared = [];
        const harness = loadController({
            userFindOne: async () => account,
            bcrypt: {
                compare: async (value, hash) => {
                    compared.push(hash);
                    return hash === 'real-hash' && value === 'right';
                },
            },
        });
        const res = createResponse();
        await harness.controller.userLogin(createRequest({ password, legalConsent: undefined }), res);
        harness.cleanup();
        assert.equal(compared.length, 1, 'the slow password check always runs once');
        assert.match(compared[0], /^(real-hash|\$2b\$10\$.{53})$/);
        return { status: res.statusCode, body: res.body };
    };

    const unknown = await signIn(null, 'right');
    assert.equal(unknown.status, 401);
    assert.deepEqual(await signIn({ ...user, active: true }, 'wrong'), unknown);
    assert.deepEqual(await signIn({ ...user, active: false }, 'wrong'), unknown);

    const deactivated = await signIn({ ...user, active: false }, 'right');
    assert.equal(deactivated.status, 403);
    assert.match(deactivated.body.message, /deactivated/);
});

test('userLogin cannot be used to get around the registration limit', async (t) => {
    let emailSent = false;
    const harness = loadController({
        registrationLimiter: async (req, res) => res.status(429).send('Too many registration attempts'),
        nodemailer: {
            EMAIL_VERIFICATION: true,
            async sendConfirmationEmail() {
                emailSent = true;
            },
        },
    });
    t.after(harness.cleanup);
    const res = createResponse();

    await harness.controller.userLogin(createRequest(), res);

    assert.equal(res.statusCode, 429);
    assert.equal(emailSent, false);
    assert.equal(harness.createdUsers.length, 0);
});

test('userLogin never registers an unknown account from a sign-in request', async (t) => {
    let emailSent = false;
    const harness = loadController({
        userRegistrationMode: true,
        nodemailer: {
            EMAIL_VERIFICATION: true,
            async sendConfirmationEmail() {
                emailSent = true;
            },
        },
    });
    t.after(harness.cleanup);
    const res = createResponse();

    await harness.controller.userLogin(
        { body: { email: 'typo@example.com', username: 'new-user', password: 'SecurePassword123!' } },
        res
    );

    assert.equal(res.statusCode, 401);
    assert.match(res.body.message, /Invalid credentials/);
    assert.equal(res.body.token, undefined);
    assert.equal(emailSent, false);
    assert.equal(harness.createdUsers.length, 0);
});

test('userLogin rejects an email paired with another account username', async (t) => {
    const harness = loadController({
        userRegistrationMode: false,
        userFindOne: async (identity) => {
            assert.deepEqual(identity, { email: 'paid@example.com', username: 'attacker' });
            return null;
        },
    });
    t.after(harness.cleanup);
    const res = createResponse();
    await harness.controller.userLogin(createRequest({ email: 'paid@example.com', username: 'attacker' }), res);
    assert.equal(res.body.token, undefined);
    assert.equal(harness.createdUsers.length, 0);
});

test('userLogin issues a token bound to the canonical database account', async (t) => {
    let payload;
    let finish;
    const completed = new Promise((resolve) => {
        finish = resolve;
    });
    const user = {
        _id: 'user_1',
        email: 'new@example.com',
        username: 'new-user',
        active: true,
        password: 'hashed-password',
        async save() {
            return this;
        },
        toObject() {
            return { ...this };
        },
    };
    const harness = loadController({
        registrationLimiter: () => assert.fail('signing in must not count as a registration'),
        userFindOne: async () => user,
        tokenEncode: (identity) => {
            payload = identity;
            return 'bound-token';
        },
        bcrypt: { compare: async () => true },
        setAuthCookie: () => {},
    });
    t.after(harness.cleanup);
    const res = createResponse();
    const json = res.json;
    res.json = function (body) {
        json.call(this, body);
        finish();
        return this;
    };
    await harness.controller.userLogin(createRequest(), res);
    await completed;
    assert.equal(payload.userId, 'user_1');
    assert.equal(payload.email, user.email);
    assert.equal(res.body.password, undefined);
    assert.equal(res.body.token, 'bound-token');
});

test('userLogin returns the two-factor challenge instead of a session when a code is required', async (t) => {
    let finish;
    const completed = new Promise((resolve) => {
        finish = resolve;
    });
    let cookieSet = false;
    let tokenIssued = false;
    const user = { _id: 'user_1', email: 'new@example.com', username: 'new-user', active: true, password: 'hash' };
    const harness = loadController({
        userFindOne: async () => user,
        tokenEncode: () => {
            tokenIssued = true;
            return 'token';
        },
        bcrypt: { compare: async () => true },
        setAuthCookie: () => {
            cookieSet = true;
        },
        loginGate: async () => ({ twoFactorRequired: true, challenge: 'challenge' }),
    });
    t.after(harness.cleanup);
    const res = createResponse();
    const json = res.json;
    res.json = function (body) {
        json.call(this, body);
        finish();
        return this;
    };

    await harness.controller.userLogin(createRequest(), res);
    await completed;

    assert.deepEqual(res.body, { twoFactorRequired: true, challenge: 'challenge' });
    assert.equal(cookieSet, false);
    assert.equal(tokenIssued, false);
});

test('userLogin answers instead of crashing when a step after the password check fails', async (t) => {
    const notFound = Object.assign(new Error('No document found for query'), { name: 'DocumentNotFoundError' });
    const cases = [
        { name: 'account deleted while signing in', saveError: notFound, status: 401 },
        { name: 'database error while saving', saveError: new Error('database down'), status: 400 },
        { name: 'two-factor check error', gateError: new Error('database down'), status: 400 },
    ];
    for (const { name, saveError, gateError, status } of cases) {
        await t.test(name, async (t) => {
            let cookieSet = false;
            const user = {
                _id: 'user_1',
                email: 'new@example.com',
                username: 'new-user',
                active: true,
                password: 'hashed-password',
                async save() {
                    throw saveError;
                },
            };
            const harness = loadController({
                userFindOne: async () => user,
                bcrypt: { compare: async () => true },
                setAuthCookie: () => {
                    cookieSet = true;
                },
                loginGate: async () => {
                    if (gateError) throw gateError;
                    return null;
                },
            });
            t.after(harness.cleanup);
            const res = createResponse();

            await harness.controller.userLogin(createRequest(), res);

            assert.equal(res.statusCode, status);
            assert.equal(res.body.token, undefined);
            assert.equal(cookieSet, false);
        });
    }
});

test('userGetMe uses an exact identity and excludes the stored token', async (t) => {
    const harness = loadController({
        userFindOne: (identity) => {
            assert.deepEqual(identity, { _id: 'user_1', email: 'owner@example.com', username: 'shared-name' });
            return {
                select: async (fields) => {
                    assert.ok(fields.split(' ').includes('-token'));
                    return { _id: 'user_1', email: 'owner@example.com' };
                },
            };
        },
    });
    t.after(harness.cleanup);
    const res = createResponse();
    await harness.controller.userGetMe(
        { user: { userId: 'user_1', email: 'owner@example.com', username: 'shared-name' } },
        res
    );
    assert.equal(res.body.token, undefined);
    assert.equal(res.body._id, 'user_1');
});

test('userDelete removes every user-owned collection and billing data', async (t) => {
    const deletedQueries = [];
    const model = (name, count) => ({
        deleteMany: async (query) => {
            deletedQueries.push({ name, query });
            return { deletedCount: count };
        },
    });
    let billingUser;
    let calendarUserIds;
    let webhookUserIds;
    const deletedUser = { _id: 'user_123', email: 'owner@example.com' };
    const harness = loadController({
        isAdmin: async () => true,
        userFindById: async () => deletedUser,
        userFindByIdAndDelete: async () => deletedUser,
        Room: model('rooms', 2),
        Booking: model('bookings', 3),
        BookingProfile: model('bookingProfiles', 1),
        EventType: model('eventTypes', 2),
        Event: model('events', 4),
        EventRegistration: model('eventRegistrations', 6),
        EmailInvitation: model('emailInvitations', 5),
        stripeLib: {
            cleanupUserBilling: async (user) => {
                billingUser = user;
            },
        },
        calendarSync: {
            removeUserConnections: async (userIds) => {
                calendarUserIds = userIds;
                return 1;
            },
        },
        webhooks: {
            removeUserWebhooks: async (userIds) => {
                webhookUserIds = userIds;
            },
        },
    });
    t.after(harness.cleanup);
    const res = createResponse();

    await harness.controller.userDelete(
        { params: { id: 'user_123' }, user: { email: 'admin@example.com', username: 'admin', password: 'secret' } },
        res
    );

    assert.equal(res.statusCode, 200);
    assert.equal(billingUser, deletedUser);
    assert.deepEqual(calendarUserIds, ['user_123']);
    assert.deepEqual(webhookUserIds, ['user_123']);
    assert.deepEqual(deletedQueries, [
        { name: 'rooms', query: { userId: 'user_123' } },
        { name: 'bookings', query: { userId: 'user_123' } },
        { name: 'bookingProfiles', query: { userId: 'user_123' } },
        { name: 'eventTypes', query: { userId: 'user_123' } },
        { name: 'events', query: { userId: 'user_123' } },
        { name: 'emailInvitations', query: { userId: 'user_123' } },
        { name: 'eventRegistrations', query: { userId: 'user_123' } },
    ]);
    assert.deepEqual(res.body.deleted, {
        rooms: 2,
        bookings: 3,
        bookingProfiles: 1,
        events: 4,
        emailInvitations: 5,
    });
});

test('userDelete keeps the account when associated data cleanup fails', async (t) => {
    let accountDeleted = false;
    const deletedUser = { _id: 'user_123', email: 'owner@example.com' };
    const harness = loadController({
        isAdmin: async () => true,
        userFindById: async () => deletedUser,
        userFindByIdAndDelete: async () => {
            accountDeleted = true;
            return deletedUser;
        },
        Room: { deleteMany: async () => Promise.reject(new Error('database unavailable')) },
    });
    t.after(harness.cleanup);
    const res = createResponse();

    await harness.controller.userDelete(
        { params: { id: 'user_123' }, user: { email: 'admin@example.com', username: 'admin', password: 'secret' } },
        res
    );

    assert.equal(res.statusCode, 400);
    assert.equal(accountDeleted, false);
});

test('userDeleteRegularUsers preserves admins, demo, and active subscription accounts', async (t) => {
    const previousDemoEmail = process.env.USER_DEMO_EMAIL;
    const previousDemoUsername = process.env.USER_DEMO_USERNAME;
    process.env.USER_DEMO_EMAIL = 'demo@example.com';
    process.env.USER_DEMO_USERNAME = 'demo';
    t.after(() => {
        if (previousDemoEmail === undefined) delete process.env.USER_DEMO_EMAIL;
        else process.env.USER_DEMO_EMAIL = previousDemoEmail;
        if (previousDemoUsername === undefined) delete process.env.USER_DEMO_USERNAME;
        else process.env.USER_DEMO_USERNAME = previousDemoUsername;
    });

    let findQuery;
    let deleteQuery;
    const associatedQueries = [];
    const users = [
        { _id: 'user_1', email: 'one@example.com' },
        { _id: 'user_2', email: 'two@example.com' },
    ];
    const model = (name) => ({
        deleteMany: async (query) => {
            associatedQueries.push({ name, query });
            return { deletedCount: 0 };
        },
    });
    const harness = loadController({
        userFind: async (query) => {
            findQuery = query;
            return users;
        },
        userDeleteMany: async (query) => {
            deleteQuery = query;
            return { deletedCount: 2 };
        },
        Room: model('rooms'),
        Booking: model('bookings'),
        BookingProfile: model('bookingProfiles'),
        Event: model('events'),
        EventRegistration: model('eventRegistrations'),
        EmailInvitation: model('emailInvitations'),
    });
    t.after(harness.cleanup);
    const res = createResponse();

    await harness.controller.userDeleteRegularUsers(
        { user: { email: 'configured-admin@example.com', username: 'configured-admin' } },
        res
    );

    assert.deepEqual(findQuery.role, { $ne: 'admin' });
    assert.deepEqual(findQuery.$nor.slice(0, 4), [
        { email: 'demo@example.com' },
        { username: 'demo' },
        { email: 'configured-admin@example.com' },
        { subscriptionStatus: 'active', subscriptionType: 'lifetime' },
    ]);
    assert.deepEqual(findQuery.$nor[4].subscriptionStatus, 'active');
    assert.deepEqual(findQuery.$nor[4].subscriptionType, { $in: ['monthly', 'yearly'] });
    assert.ok(findQuery.$nor[4].subscriptionExpiresAt.$gt instanceof Date);
    assert.deepEqual(
        associatedQueries,
        ['rooms', 'bookings', 'bookingProfiles', 'events', 'emailInvitations', 'eventRegistrations'].map((name) => ({
            name,
            query: { userId: { $in: ['user_1', 'user_2'] } },
        }))
    );
    assert.deepEqual(deleteQuery, { _id: { $in: ['user_1', 'user_2'] } });
    assert.deepEqual(res.body, {
        message: '2 users and their associated data have been deleted',
        deletedCount: 2,
    });
});

test('userDeleteRegularUsers retains user records when billing cleanup fails', async (t) => {
    let usersDeleted = false;
    const harness = loadController({
        userFind: async () => [{ _id: 'user_1', email: 'one@example.com' }],
        userDeleteMany: async () => {
            usersDeleted = true;
            return { deletedCount: 1 };
        },
        stripeLib: {
            cleanupUserBilling: async () => {
                throw new Error('Stripe unavailable');
            },
        },
    });
    t.after(harness.cleanup);
    const res = createResponse();

    await harness.controller.userDeleteRegularUsers({ user: { email: 'admin@example.com', username: 'admin' } }, res);

    assert.equal(res.statusCode, 400);
    assert.equal(usersDeleted, false);
    assert.deepEqual(res.body, { message: 'Stripe unavailable' });
});

test('userDeleteRegularUsers retains user records when associated data cleanup fails', async (t) => {
    let usersDeleted = false;
    const harness = loadController({
        userFind: async () => [{ _id: 'user_1', email: 'one@example.com' }],
        userDeleteMany: async () => {
            usersDeleted = true;
            return { deletedCount: 1 };
        },
        Event: {
            deleteMany: async () => {
                throw new Error('MongoDB unavailable');
            },
        },
    });
    t.after(harness.cleanup);
    const res = createResponse();

    await harness.controller.userDeleteRegularUsers({ user: { email: 'admin@example.com', username: 'admin' } }, res);

    assert.equal(res.statusCode, 400);
    assert.equal(usersDeleted, false);
    assert.deepEqual(res.body, { message: 'MongoDB unavailable' });
});

function chainableQuery(result, calls = {}) {
    return {
        select(fields) {
            calls.select = fields;
            return this;
        },
        sort(order) {
            calls.sort = order;
            return this;
        },
        async lean() {
            return result;
        },
    };
}

const BCRYPT_HASH = '$2a$10$' + 'a'.repeat(53);

function createBackup(users, overrides = {}) {
    return { format: 'mirotalkwebrtc-users', schemaVersion: 1, users, ...overrides };
}

test('userExport returns a versioned backup without session or reset secrets', async (t) => {
    const calls = {};
    const harness = loadController({
        userFind: () => chainableQuery([{ _id: 'u1', email: 'one@example.com', password: BCRYPT_HASH }], calls),
    });
    t.after(harness.cleanup);
    const res = createResponse();
    res.headers = {};
    res.setHeader = (name, value) => {
        res.headers[name] = value;
    };

    await harness.controller.userExport({ user: { email: 'admin@example.com' } }, res);

    assert.equal(res.statusCode, 200);
    assert.equal(res.headers['Cache-Control'], 'no-store');
    assert.equal(res.body.format, 'mirotalkwebrtc-users');
    assert.equal(res.body.schemaVersion, 1);
    assert.equal(res.body.appVersion, require('../package.json').version);
    assert.equal(res.body.count, 1);
    assert.equal(res.body.users[0].password, BCRYPT_HASH);
    for (const field of ['-token', '-resetPasswordToken', '-resetPasswordExpires']) {
        assert.ok(calls.select.split(' ').includes(field), `${field} must be excluded`);
    }
});

test('userImport rejects files that are not users backups', async (t) => {
    const harness = loadController();
    t.after(harness.cleanup);

    for (const [backup, message] of [
        [undefined, 'Invalid backup file'],
        [{ format: 'other', schemaVersion: 1, users: [{}] }, 'This file is not a MiroTalk users backup'],
        [createBackup([{}], { schemaVersion: '<img>' }), 'Unsupported backup schema version'],
        [createBackup([]), 'The backup does not contain any users'],
    ]) {
        const res = createResponse();
        await harness.controller.userImport({ body: { backup, dryRun: true } }, res);
        assert.equal(res.statusCode, 400);
        assert.equal(res.body.message, message);
    }
});

test('userImport dry run reports new, existing, conflicting and invalid users without writing', async (t) => {
    let inserted = false;
    const harness = loadController({
        userFind: () =>
            chainableQuery([
                { _id: 'aaaaaaaaaaaaaaaaaaaaaaaa', email: 'Existing@Example.com', stripeCustomerId: 'cus_taken' },
            ]),
        userInsertMany: async () => {
            inserted = true;
            return [];
        },
    });
    t.after(harness.cleanup);
    const res = createResponse();

    await harness.controller.userImport(
        {
            body: {
                dryRun: true,
                backup: createBackup([
                    { email: 'new@example.com', username: 'new', password: BCRYPT_HASH },
                    { email: 'existing@example.com', username: 'existing' },
                    { _id: 'aaaaaaaaaaaaaaaaaaaaaaaa', email: 'other@example.com', username: 'other' },
                    { email: 'billing@example.com', username: 'billing', stripeCustomerId: 'cus_taken' },
                    { email: 'new@example.com', username: 'duplicate' },
                    { email: 'plain@example.com', username: 'plain', password: 'SecurePassword123!' },
                    { email: 'not-an-email', username: 'bad' },
                    { email: 'role@example.com', username: 'role', role: 'superuser' },
                ]),
            },
        },
        res
    );

    assert.equal(inserted, false);
    assert.equal(res.body.dryRun, true);
    assert.equal(res.body.total, 8);
    assert.equal(res.body.toCreate, 1);
    assert.equal(res.body.created, 0);
    assert.deepEqual(
        res.body.skipped.map(({ email, reason }) => [email, reason]),
        [
            ['existing@example.com', 'Email already exists'],
            ['other@example.com', 'User ID already exists'],
            ['billing@example.com', 'Stripe billing is already linked to another user'],
            ['new@example.com', 'Email already exists'],
        ]
    );
    assert.deepEqual(
        res.body.invalid.map(({ reason }) => reason),
        ['Invalid password hash', 'Invalid email', 'Invalid role']
    );
});

test('userImport restores users with their ids, hashes, billing and timestamps', async (t) => {
    let insertedDocs;
    let insertOptions;
    const harness = loadController({
        userFind: () => chainableQuery([]),
        userInsertMany: async (docs, options) => {
            insertedDocs = docs;
            insertOptions = options;
            return docs;
        },
    });
    t.after(harness.cleanup);
    const res = createResponse();

    await harness.controller.userImport(
        {
            user: { email: 'admin@example.com' },
            body: {
                backup: createBackup([
                    {
                        _id: 'bbbbbbbbbbbbbbbbbbbbbbbb',
                        email: 'restored@example.com',
                        username: 'restored',
                        password: BCRYPT_HASH,
                        role: 'admin',
                        allow: ['P2P'],
                        allowedRooms: ['team'],
                        active: true,
                        subscriptionType: 'lifetime',
                        subscriptionStatus: 'active',
                        stripeCustomerId: 'cus_1',
                        createdAt: '2025-01-02T03:04:05.000Z',
                        token: 'must-not-be-imported',
                        resetPasswordToken: 'must-not-be-imported',
                    },
                ]),
            },
        },
        res
    );

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.created, 1);
    assert.equal(res.body.failed, 0);
    assert.equal(res.body.stripeSyncAvailable, true);
    assert.equal(res.body.stripeLinkedCount, 1);
    assert.deepEqual(res.body.stripeSyncIds, ['bbbbbbbbbbbbbbbbbbbbbbbb']);
    assert.deepEqual(insertOptions, { ordered: false });
    const [doc] = insertedDocs;
    assert.equal(doc._id, 'bbbbbbbbbbbbbbbbbbbbbbbb');
    assert.equal(doc.password, BCRYPT_HASH);
    assert.equal(doc.role, 'admin');
    assert.equal(doc.stripeCustomerId, 'cus_1');
    assert.equal(doc.createdAt.toISOString(), '2025-01-02T03:04:05.000Z');
    assert.equal(doc.token, undefined);
    assert.equal(doc.resetPasswordToken, undefined);
});

test('userImport reports partially failed inserts', async (t) => {
    const harness = loadController({
        userFind: () => chainableQuery([]),
        userInsertMany: async (docs) => {
            const error = new Error('E11000 duplicate key');
            error.insertedDocs = docs.slice(1);
            throw error;
        },
    });
    t.after(harness.cleanup);
    const res = createResponse();

    await harness.controller.userImport(
        {
            body: {
                backup: createBackup([
                    { email: 'one@example.com', username: 'one' },
                    { email: 'two@example.com', username: 'two' },
                ]),
            },
        },
        res
    );

    assert.equal(res.body.created, 1);
    assert.equal(res.body.failed, 1);
});

test('user timestamps default to the document creation time, not module load time', async () => {
    const User = require('../backend/models/users');
    const first = new User({ email: 'a@example.com' });
    await new Promise((resolve) => setTimeout(resolve, 5));
    const second = new User({ email: 'b@example.com' });
    assert.ok(second.createdAt > first.createdAt);
    assert.ok(second.updatedAt > first.updatedAt);
});
