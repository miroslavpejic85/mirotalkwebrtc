'use strict';

const User = require('../models/users');
const Room = require('../models/room');
const Booking = require('../models/booking');
const BookingProfile = require('../models/bookingProfile');
const EventType = require('../models/eventType');
const Event = require('../models/event');
const EventRegistration = require('../models/eventRegistration');
const EmailInvitation = require('../models/emailInvitation');
const nodemailer = require('../lib/nodemailer');
const stripeLib = require('../lib/stripe');
const calendarSync = require('../lib/calendarSync');
const webhooks = require('../lib/webhooks');
const utils = require('../common/utils');
const logs = require('../common/logs');
const config = require('../config');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const { setAuthCookie } = require('../common/authCookie');
const { createSessionToken, issueLoginSession } = require('../common/loginSession');
const { toSafeUser } = require('../common/safeUser');
const { isValidSfuPass } = require('../common/sfuPass');
const { getUsernameError, findUserByEmailOrUsername } = require('../common/usernames');
const { isOidcEnabled } = require('../middleware/oidc');
const { registrationLimiter } = require('../middleware/rateLimiter');
const twoFactorControllers = require('./twoFactor');

const log = new logs('Controllers-users');

// With OIDC the identity provider creates the accounts: local sign-ups could claim someone else's email first.
const USER_REGISTRATION_MODE = process.env.USER_REGISTRATION_MODE == 'true' && !isOidcEnabled();
const LEGAL_POLICY_VERSION = process.env.LEGAL_POLICY_VERSION || '2026-09-18';
const { version: APP_VERSION } = require('../../package.json');

const USERS_BACKUP_FORMAT = 'mirotalkwebrtc-users';
const USERS_BACKUP_SCHEMA_VERSION = 1;
const USERS_IMPORT_MAX = 20000;
const USERS_IMPORT_REPORT_LIMIT = 100;
// Session/reset secrets are never exported; select:false email keys are excluded by the schema.
// Two-factor state is not exported: secrets are never exported, so restoring "enabled" without them would lock users out.
const USERS_BACKUP_EXCLUDED_FIELDS =
    '-token -sessionVersion -resetPasswordToken -resetPasswordExpires -twoFactorEnabled -twoFactorEnabledAt -__v';
const BCRYPT_HASH_REGEX = /^\$2[abxy]\$\d{2}\$[./A-Za-z0-9]{53}$/;
const OBJECT_ID_REGEX = /^[a-f\d]{24}$/i;
const IMPORT_ROLES = ['admin', 'guest'];
const IMPORT_SUBSCRIPTION_TYPES = ['monthly', 'yearly', 'lifetime'];
const IMPORT_SUBSCRIPTION_STATUSES = ['active', 'inactive', 'canceled'];
const IMPORT_STRIPE_ID_FIELDS = [
    'stripeCustomerId',
    'stripeSubscriptionId',
    'stripeLifetimePaymentIntentId',
    'stripeLifetimeCheckoutSessionId',
];

const USER_DEMO = {
    enabled: process.env.USER_DEMO_MODE == 'true',
    username: process.env.USER_DEMO_USERNAME,
    password: process.env.USER_DEMO_PASSWORD,
    email: process.env.USER_DEMO_EMAIL,
};

// Hash of a random value nobody knows, compared when the account does not exist: without it the faster answer
// would tell which accounts exist. Same cost as real passwords.
const UNKNOWN_USER_HASH = '$2b$10$Nq0x2aFpUFOdAW.I17OFQeFSslAIxaHEmSyGKYCDBfKdb2H1wmwd.';

const INVALID_CREDENTIALS_MESSAGE = '⚠️ Invalid credentials. <br/> Please check your email, username and password.';
const EMAIL_EXISTS_RESPONSE = {
    code: 'EMAIL_EXISTS',
    message: 'An account with this email already exists. Sign in or reset your password.',
};
const REGISTRATION_DISABLED_RESPONSE = {
    code: 'REGISTRATION_DISABLED',
    message: 'New account registration is disabled. Please contact the administrator for access.',
};
const SIGNUP_PLANS = ['monthly', 'yearly', 'lifetime'];

function getLegalConsent(body) {
    if (body.legalConsent !== true || body.legalVersion !== LEGAL_POLICY_VERSION) return null;
    return {
        termsAcceptedAt: new Date(),
        termsVersion: LEGAL_POLICY_VERSION,
        privacyPolicyVersion: LEGAL_POLICY_VERSION,
    };
}

// Plan picked on the pricing page before signing up; carried through the confirmation link.
function getSignupPlan(plan) {
    return SIGNUP_PLANS.includes(plan) ? plan : null;
}

function getConfirmationCode(token, plan) {
    return plan ? `?token=${token}&plan=${plan}` : `?token=${token}`;
}

// What an account needs from the password chosen at sign-up, without keeping the password itself.
async function getCredentials({ email, username, password }) {
    return {
        passwordHash: await bcrypt.hash(password, 10),
        admin: utils.isEnvAdmin(email, username, password),
    };
}

// The account is created only when the emailed link is opened, so the link carries its data.
async function createConfirmationToken({ email, username, password, legalConsent }) {
    return utils.tokenEncode({
        username,
        email,
        ...(await getCredentials({ email, username, password })),
        ...legalConsent,
        purpose: utils.TOKEN_PURPOSE.confirmation,
    });
}

async function createActiveUser({ email, username, passwordHash, admin, legalConsent }) {
    const userData = new User({
        email,
        username,
        password: passwordHash,
        role: admin ? 'admin' : 'guest',
        active: true,
        ...legalConsent,
        createdAt: new Date().toISOString(),
    });
    return userData.save();
}

// Issue the same session token as a regular login so new users land signed in.
async function signInNewUser(res, user) {
    const loginToken = createSessionToken(user);
    setAuthCookie(res, loginToken);
    const safeUser = { ...toSafeUser(user), token: loginToken };
    delete safeUser.stripeCustomerId;
    delete safeUser.stripeSubscriptionId;
    // Self-hosted deployments show their purchase message once on the first dashboard visit.
    if (!config?.SAAS?.enabled) {
        safeUser.welcomeMessage = `<div class="account-created">
            <h3>Welcome aboard!</h3>
            <p>Your account is ready.</p>
            ${nodemailer.getUpgradeMessage('/pricing')}
        </div>`;
    }
    return safeUser;
}

async function userCreate(req, res) {
    try {
        if (USER_REGISTRATION_MODE != true) {
            return res.status(403).json(REGISTRATION_DISABLED_RESPONSE);
        }
        const { email, username, password } = req.body;
        const legalConsent = getLegalConsent(req.body);
        if (!legalConsent) {
            return res.status(400).json({ message: 'Current Terms of Service and Privacy Policy must be accepted' });
        }
        if (!email || !username || !password) {
            return res.status(400).json({ message: 'Username, email and password are required.' });
        }
        if (await User.findOne({ email })) {
            log.debug('User already exist');
            return res.status(409).json(EMAIL_EXISTS_RESPONSE);
        }
        const usernameError = await getUsernameError(username, email);
        if (usernameError) return res.status(409).json(usernameError);

        if (nodemailer.EMAIL_VERIFICATION) {
            log.debug('New user, send email confirmation');
            const token = await createConfirmationToken({ username, email, password, legalConsent });
            const confirmationCode = getConfirmationCode(token, getSignupPlan(req.body.plan));
            await nodemailer.sendConfirmationEmail(username, email, confirmationCode);
            log.debug('New user, sent email confirmation');
            return res.status(201).send({
                pending: true,
                message: 'Check your inbox to confirm your account.',
            });
        }

        log.debug('New user, no email verification needed, going to add it the storage');
        const userSaveData = await createActiveUser({
            email,
            username,
            legalConsent,
            ...(await getCredentials({ email, username, password })),
        });
        log.debug('User create OK', { email });
        const secondStep = await twoFactorControllers.loginGate(userSaveData, password);
        if (secondStep) return res.status(200).json(secondStep);
        res.status(201).json(await signInNewUser(res, userSaveData));
    } catch (error) {
        if (error.code === 11000) return res.status(409).json(EMAIL_EXISTS_RESPONSE);
        log.error('User', error);
        res.status(400).json({ message: error.message });
    }
}

/**
 * Public endpoint exposing whether the shared demo account is available.
 * Credentials are only returned when USER_DEMO_MODE is enabled, so the
 * landing page can offer a one-click "Try the demo" login. When disabled,
 * no credentials leak to the client.
 */
async function userDemoConfig(req, res) {
    try {
        if (!USER_DEMO.enabled) {
            return res.status(200).json({ enabled: false });
        }
        return res.status(200).json({
            enabled: true,
            username: USER_DEMO.username,
            email: USER_DEMO.email,
            password: USER_DEMO.password,
        });
    } catch (error) {
        log.error('userDemoConfig', error);
        res.status(400).json({ enabled: false });
    }
}

// Counts a sign-up made through the login route together with POST /user. Answers 429 and returns false over the limit.
function withinRegistrationLimit(req, res) {
    return new Promise((resolve, reject) => {
        const next = (error) => (error ? reject(error) : resolve(true));
        Promise.resolve(registrationLimiter(req, res, next)).then(() => resolve(false), reject);
    });
}

async function userLogin(req, res) {
    try {
        const { email, username, password } = req.body;
        if (!email || !username || !password) {
            return res.status(400).json({ message: 'Username, email and password are required.' });
        }

        const isUserDemo =
            USER_DEMO.enabled &&
            email === USER_DEMO.email &&
            username === USER_DEMO.username &&
            password === USER_DEMO.password;

        const userFindOne = await User.findOne({ email, username });

        // Checked before anything else, so every failed sign-in gets the same answer in the same time.
        // Awaited (no callback) so the catch below also covers every failure after the password check.
        const isPasswordValid = await bcrypt.compare(password, userFindOne?.password || UNKNOWN_USER_HASH);
        if (userFindOne && !isPasswordValid) {
            log.debug('User found, wrong password!');
            return res.status(401).json({ message: INVALID_CREDENTIALS_MESSAGE });
        }

        if (!Object.is(userFindOne, null) && userFindOne.active) {
            log.debug('User found, but we going to check if the provided username is correct');
            if (userFindOne.username !== username) {
                log.debug('User found, wrong username!');
                return res.status(401).json({ message: INVALID_CREDENTIALS_MESSAGE });
            }
            log.debug('User found, just refresh the token');
            if ((await utils.isAdmin(email, username, password)) && userFindOne.role !== 'admin') {
                userFindOne.role = 'admin';
            }
            // A correct password alone does not sign in when two-factor sign-in is on (or required).
            const secondStep = await twoFactorControllers.loginGate(userFindOne, password);
            if (secondStep) {
                log.debug('User password OK, two-factor code required', { userId: String(userFindOne._id) });
                return res.status(200).json(secondStep);
            }
            const safeUser = await issueLoginSession(res, userFindOne);
            log.debug('User login OK', { userId: String(userFindOne._id) });
            return res.status(201).json(safeUser);
        } else {
            if (!Object.is(userFindOne, null) && !userFindOne.active) {
                log.debug('User found but account is deactivated');
                return res.status(403).send({
                    message:
                        '⚠️ Your account has been deactivated by the administrator. <br/> Please contact the admin for assistance.',
                });
            }
            if (USER_REGISTRATION_MODE != true) {
                log.error('USER REGISTRATION MODE DISABLED, user not found!');
                return res.status(401).json({ message: INVALID_CREDENTIALS_MESSAGE });
            }
            // Sign-in requests never carry legal consent: an unknown account is a typo, not a sign-up.
            if (!isUserDemo && req.body.legalConsent === undefined) {
                log.debug('User not found on sign in');
                return res.status(401).json({ message: INVALID_CREDENTIALS_MESSAGE });
            }
            const legalConsent = isUserDemo ? {} : getLegalConsent(req.body);
            if (!isUserDemo && !legalConsent) {
                return res
                    .status(400)
                    .json({ message: 'Current Terms of Service and Privacy Policy must be accepted' });
            }
            if (!isUserDemo && !(await withinRegistrationLimit(req, res))) return;
            if (!isUserDemo && (await User.findOne({ email }))) {
                log.debug('User login, email already registered with another username');
                return res.status(409).json(EMAIL_EXISTS_RESPONSE);
            }
            const usernameError = isUserDemo ? null : await getUsernameError(username, email);
            if (usernameError) return res.status(409).json(usernameError);
            log.debug(`User demo: ${isUserDemo}`);
            if (!isUserDemo && nodemailer.EMAIL_VERIFICATION) {
                const confirmationToken = await createConfirmationToken({ username, email, password, legalConsent });
                log.debug('New user, send email confirmation');
                const confirmationCode = getConfirmationCode(confirmationToken, getSignupPlan(req.body.plan));
                await nodemailer.sendConfirmationEmail(username, email, confirmationCode);
                log.debug('User login, sent email confirmation');
                return res.status(201).send({
                    pending: true,
                    message: 'Check your inbox to confirm your account.',
                });
            } else {
                log.debug('No email verification, add user to storage...');
                const userSaveData = await createActiveUser({
                    email,
                    username,
                    legalConsent,
                    ...(await getCredentials({ email, username, password })),
                });
                log.debug('User create OK', { email });
                // A new admin account must still set up two-factor sign-in when ADMIN_REQUIRE_2FA is on.
                const secondStep = await twoFactorControllers.loginGate(userSaveData, password);
                if (secondStep) return res.status(200).json(secondStep);
                return res.status(201).json(await signInNewUser(res, userSaveData));
            }
        }
    } catch (error) {
        if (error.code === 11000) return res.status(409).json(EMAIL_EXISTS_RESPONSE);
        if (error.name === 'DocumentNotFoundError') {
            log.debug('User deleted while signing in');
            return res.status(401).json({ message: INVALID_CREDENTIALS_MESSAGE });
        }
        log.error('login', error);
        res.status(400).json({ message: error.message });
    }
}

async function userIsAuth(req, res) {
    try {
        const { email, username, password } = req.body;

        const userFindOne = await findUserByEmailOrUsername(email, username);

        if (Object.is(userFindOne, null) || !userFindOne.active) {
            log.debug('user not found!', email);
            return res.status(201).json({ message: false });
        }

        // MiroTalk SFU sends back the pass it got from tokenSFU instead of the password.
        if (isValidSfuPass(userFindOne, password)) return res.status(201).json({ message: true });

        bcrypt
            .compare(password, userFindOne.password)
            .then((isPasswordValid) => {
                log.debug('bcrypt compare isPasswordValid', isPasswordValid);
                return res.status(201).json({ message: isPasswordValid });
            })
            .catch((error) => {
                log.error('bcrypt compare error', error);
                return res.status(400).json({ message: error.message });
            });
    } catch (error) {
        log.error('userIsAuth', error);
        res.status(400).json({ message: error.message });
    }
}

async function userIsRoomAllowed(req, res) {
    try {
        log.debug('userIsRoomAllowed query', req.body);

        const { email, username, room } = req.body;

        const userFindOne = await findUserByEmailOrUsername(email, username);

        if (Object.is(userFindOne, null) || !userFindOne.active) {
            log.debug('user not found!', email);
            return res.status(201).json({ message: false });
        }

        const roomAllowedForUser = userFindOne.allowedRooms.includes('*') || userFindOne.allowedRooms.includes(room);

        log.debug('userIsRoomAllowed', roomAllowedForUser);

        return roomAllowedForUser
            ? res.status(201).json({ message: roomAllowedForUser })
            : res.status(400).json({ message: false });
    } catch (error) {
        log.error('userIsRoomAllowed', error);
        res.status(400).json({ message: error.message });
    }
}

async function userRoomsAllowed(req, res) {
    try {
        log.debug('userRoomsAllowed query', req.body);

        const { email, username } = req.body;

        const userFindOne = await findUserByEmailOrUsername(email, username);

        if (Object.is(userFindOne, null) || !userFindOne.active) {
            log.debug('user not found!', email);
            return res.status(201).json({ message: false });
        }

        const roomsAllowedForUser = userFindOne.allowedRooms;

        log.debug('userRoomsAllowed', roomsAllowedForUser);

        res.status(201).json({ message: roomsAllowedForUser });
    } catch (error) {
        log.error('userRoomsAllowed', error);
        res.status(400).json({ message: error.message });
    }
}

function getConfirmationRedirect(status, plan, choosePlan = false) {
    const params = new URLSearchParams({ status });
    if (plan) params.set('plan', plan);
    if (choosePlan) params.set('next', 'plan');
    return `/confirmation?${params}`;
}

async function userConfirmation(req, res) {
    const plan = getSignupPlan(req.query?.plan);
    try {
        if (USER_REGISTRATION_MODE != true) return res.redirect(getConfirmationRedirect('invalid', plan));
        const { token } = req.query;
        const decoded = utils.tokenDecode(token, utils.TOKEN_PURPOSE.confirmation);
        if (!decoded) return res.redirect(getConfirmationRedirect('invalid', plan));
        const userFindOne = await User.findOne({ email: decoded.email });
        if (!userFindOne || Object.keys(userFindOne).length === 0) {
            // Taken while the link was waiting: the page asks to sign up again, where another one can be chosen.
            if (await getUsernameError(decoded.username, decoded.email)) {
                log.debug('Username taken before the confirmation', { email: decoded.email });
                return res.redirect(getConfirmationRedirect('invalid', plan));
            }
            log.debug('User confirmed by email, going to add it the storage');
            const userData = await createActiveUser({
                email: decoded.email,
                username: decoded.username,
                // Links sent by older versions carry the password instead of its hash.
                ...(decoded.passwordHash ? decoded : await getCredentials(decoded)),
                legalConsent: {
                    termsAcceptedAt: decoded.termsAcceptedAt || null,
                    termsVersion: decoded.termsVersion || null,
                    privacyPolicyVersion: decoded.privacyPolicyVersion || null,
                },
            });
            log.debug('User create OK', { email: userData.email });
            // The first confirmation proves email ownership, so sign the user in right away,
            // unless the account must set up two-factor sign-in first (then it signs in normally).
            if (!(await twoFactorControllers.loginGate(userData))) {
                await signInNewUser(res, userData);
            }
            // In SaaS mode the workspace stays locked until a plan is active; admins are exempt.
            const choosePlan = !!config?.SAAS?.enabled && userData.role !== 'admin';
            res.redirect(getConfirmationRedirect('success', plan, choosePlan));
            if (nodemailer.EMAIL_VERIFICATION) {
                log.debug('Send email to the user');
                nodemailer.sendConfirmationOkEmail(userData.username, userData.email, { choosePlan, plan });
            }
        } else {
            log.debug('User already confirmed');
            res.redirect(getConfirmationRedirect('already', plan));
        }
    } catch (error) {
        // Duplicate email: the account was already created (double click / link prefetch race, or email taken)
        if (error.code === 11000) {
            log.warn('confirmationUser duplicate email, already confirmed');
            return res.redirect(getConfirmationRedirect('already', plan));
        }
        log.error('confirmationUser', error);
        if (error.name === 'TokenExpiredError') return res.redirect(getConfirmationRedirect('expired', plan));
        if (error.name === 'JsonWebTokenError' || error.name === 'SyntaxError') {
            return res.redirect(getConfirmationRedirect('invalid', plan));
        }
        res.redirect(getConfirmationRedirect('error', plan));
    }
}

async function userResendConfirmation(req, res) {
    try {
        if (USER_REGISTRATION_MODE != true) {
            return res.status(403).json(REGISTRATION_DISABLED_RESPONSE);
        }
        if (!nodemailer.EMAIL_VERIFICATION) {
            return res.status(400).json({ message: 'Email confirmation is not required.' });
        }

        const { email, username, password } = req.body;
        const legalConsent = getLegalConsent(req.body);
        if (!email || !username || !password || !legalConsent) {
            return res.status(400).json({ message: 'Valid registration details and consent are required.' });
        }

        const userFindOne = await User.findOne({ email });
        if (userFindOne && Object.keys(userFindOne).length > 0) {
            return res.status(409).json({ confirmed: true, message: 'This account is already confirmed.' });
        }
        const usernameError = await getUsernameError(username, email);
        if (usernameError) return res.status(409).json(usernameError);

        const token = await createConfirmationToken({ username, email, password, legalConsent });
        await nodemailer.sendConfirmationEmail(
            username,
            email,
            getConfirmationCode(token, getSignupPlan(req.body.plan))
        );
        return res.status(200).json({
            pending: true,
            message: 'A new confirmation link has been sent.',
        });
    } catch (error) {
        log.error('userResendConfirmation', error);
        res.status(400).json({ message: 'We could not resend the confirmation email. Please try again.' });
    }
}

async function userGetAll(req, res) {
    try {
        const users = await User.find()
            .select(
                '_id email username role allow allowedRooms active accountSetupPending subscriptionType subscriptionStatus subscriptionExpiresAt stripeCustomerId stripeSubscriptionId twoFactorEnabled createdAt updatedAt'
            )
            .sort({ createdAt: -1 })
            .lean();
        res.json(
            await Promise.all(
                users.map(async ({ stripeCustomerId, stripeSubscriptionId, accountSetupPending, ...user }) => ({
                    ...user,
                    invitationPending: accountSetupPending === true,
                    subscriptionManagedByStripe: !!(stripeCustomerId || stripeSubscriptionId),
                    stripeSubscriptionDashboardUrl: stripeSubscriptionId
                        ? stripeLib.isEnabled()
                            ? await stripeLib.getSubscriptionDashboardUrl(stripeSubscriptionId)
                            : `https://dashboard.stripe.com${process.env.STRIPE_SECRET_KEY?.startsWith('sk_test_') ? '/test' : ''}/subscriptions/${encodeURIComponent(stripeSubscriptionId)}`
                        : null,
                }))
            )
        );
    } catch (error) {
        log.error('getAllUsers', error);
        res.status(400).json({ message: error.message });
    }
}

async function userGet(req, res) {
    try {
        const data = await User.findById(req.params.id).select(
            '-password -token -sessionVersion -resetPasswordToken -resetPasswordExpires'
        );
        if (!data) {
            return res.status(404).json({ message: 'User not found' });
        }

        const isAdmin = await utils.isAdmin(req.user.email, req.user.username, req.user.password);

        if (!isAdmin && data.email !== req.user.email) {
            return res.status(403).json({ message: 'You can only read your own account' });
        }

        res.json(data);
    } catch (error) {
        log.error('getUser', error);
        res.status(400).json({ message: error.message });
    }
}

async function userUpdate(req, res) {
    try {
        const id = req.params.id;
        const {
            username,
            password,
            email,
            role,
            active,
            allow,
            allowedRooms,
            subscriptionType,
            subscriptionStatus,
            subscriptionExpiresAt,
        } = req.body;
        const options = { returnDocument: 'after' };

        const user = await User.findById(id).select('email username stripeCustomerId stripeSubscriptionId').lean();
        if (!user) {
            return res.status(404).json({ message: 'User not found' });
        }

        const isAdmin = await utils.isAdmin(req.user.email, req.user.username, req.user.password);

        if (!isAdmin && user.email !== req.user.email) {
            return res.status(403).json({ message: 'You can only update your own account' });
        }

        // Changing your own password needs the current one (POST /password/change), so a stolen session cannot do it.
        if (password && user.email === req.user.email) {
            return res.status(400).json({
                code: 'USE_PASSWORD_CHANGE',
                message: 'Use Change password in your account to update your own password',
            });
        }

        // Only a new username is checked, so accounts that already share one can still be edited.
        if (username && username !== user.username) {
            const usernameError = await getUsernameError(username, (isAdmin && email) || user.email, id);
            if (usernameError) return res.status(409).json(usernameError);
        }

        const updatedFields = {};

        // Username is allowed for both admin and self
        if (username !== undefined) updatedFields.username = username;

        // Only an admin gets here with a password: set a new one for another user
        if (password) {
            updatedFields.password = await bcrypt.hash(password, 10);
            updatedFields.accountSetupPending = false;
        }

        // Administrative fields
        if (isAdmin) {
            const hasSubscriptionUpdate =
                subscriptionType !== undefined ||
                subscriptionStatus !== undefined ||
                subscriptionExpiresAt !== undefined;
            if (hasSubscriptionUpdate && (user.stripeCustomerId || user.stripeSubscriptionId)) {
                return res.status(409).json({ message: 'Stripe-managed subscriptions must be changed through Stripe' });
            }
            if (email !== undefined) updatedFields.email = email;
            if (role !== undefined) updatedFields.role = role;
            if (active !== undefined) updatedFields.active = active;
            if (allow !== undefined) updatedFields.allow = allow;
            if (allowedRooms !== undefined) updatedFields.allowedRooms = allowedRooms;
            if (subscriptionType !== undefined) updatedFields.subscriptionType = subscriptionType;
            if (subscriptionStatus !== undefined) updatedFields.subscriptionStatus = subscriptionStatus;
            if (subscriptionExpiresAt !== undefined) updatedFields.subscriptionExpiresAt = subscriptionExpiresAt;
        }

        updatedFields.updatedAt = new Date().toISOString();

        const update = { $set: updatedFields };
        // A new password signs the user out everywhere and cancels a pending reset link.
        if (password) {
            update.$inc = { sessionVersion: 1 };
            update.$unset = { resetPasswordToken: 1, resetPasswordExpires: 1 };
        }

        log.debug('Updating user data', { id, updatedFields });
        const result = await User.findByIdAndUpdate(id, update, options);
        return res.send(toSafeUser(result));
    } catch (error) {
        log.error('updateUser', error);
        res.status(400).json({ message: 'Error updating user' });
    }
}

async function userDelete(req, res) {
    try {
        const id = req.params.id;
        const dataUser = await User.findById(id);
        if (!dataUser) return res.status(404).json({ message: 'User not found' });

        const isAdmin = await utils.isAdmin(req.user.email, req.user.username, req.user.password);

        if (!isAdmin && dataUser.email !== req.user.email) {
            return res.status(403).json({ message: 'You can only delete your own account' });
        }

        const userId = String(dataUser._id);
        const [rooms, bookings, bookingProfiles, , events, emailInvitations] = await Promise.all([
            Room.deleteMany({ userId }),
            Booking.deleteMany({ userId }),
            BookingProfile.deleteMany({ userId }),
            EventType.deleteMany({ userId }),
            Event.deleteMany({ userId }),
            EmailInvitation.deleteMany({ userId }),
            EventRegistration.deleteMany({ userId }),
        ]);
        await calendarSync.removeUserConnections([userId]);
        await webhooks.removeUserWebhooks([userId]);
        await stripeLib.cleanupUserBilling(dataUser);
        await User.findByIdAndDelete(id);

        const deleted = {
            rooms: rooms.deletedCount,
            bookings: bookings.deletedCount,
            bookingProfiles: bookingProfiles.deletedCount,
            events: events.deletedCount,
            emailInvitations: emailInvitations.deletedCount,
        };
        log.debug(`Deleted user ${userId} and associated data`, deleted);
        return res.json({
            message: `The user with id ${userId} and all associated data has been deleted`,
            deleted,
        });
    } catch (error) {
        log.error('deleteUser', error);
        res.status(400).json({ message: error.message });
    }
}

async function userDeleteRegularUsers(req, res) {
    try {
        const protectedAccounts = [
            ...(USER_DEMO.email ? [{ email: USER_DEMO.email }] : []),
            ...(USER_DEMO.username ? [{ username: USER_DEMO.username }] : []),
            ...(req.user?.email ? [{ email: req.user.email }] : []),
            { subscriptionStatus: 'active', subscriptionType: 'lifetime' },
            {
                subscriptionStatus: 'active',
                subscriptionType: { $in: ['monthly', 'yearly'] },
                subscriptionExpiresAt: { $gt: new Date() },
            },
        ];
        const query = {
            role: { $ne: 'admin' },
            $nor: protectedAccounts,
        };
        const users = await User.find(query);

        if (users.length === 0) {
            return res.json({ message: 'No users found to delete', deletedCount: 0 });
        }

        const userIds = users.map((user) => String(user._id));
        for (const user of users) {
            await stripeLib.cleanupUserBilling(user);
        }
        await Promise.all([
            Room.deleteMany({ userId: { $in: userIds } }),
            Booking.deleteMany({ userId: { $in: userIds } }),
            BookingProfile.deleteMany({ userId: { $in: userIds } }),
            EventType.deleteMany({ userId: { $in: userIds } }),
            Event.deleteMany({ userId: { $in: userIds } }),
            EmailInvitation.deleteMany({ userId: { $in: userIds } }),
            EventRegistration.deleteMany({ userId: { $in: userIds } }),
            calendarSync.removeUserConnections(userIds),
            webhooks.removeUserWebhooks(userIds),
        ]);
        const result = await User.deleteMany({ _id: { $in: users.map((user) => user._id) } });

        return res.json({
            message: `${result.deletedCount} users and their associated data have been deleted`,
            deletedCount: result.deletedCount,
        });
    } catch (error) {
        log.error('userDeleteRegularUsers', error);
        res.status(400).json({ message: error.message });
    }
}

async function userGetMe(req, res) {
    try {
        const { userId, email, username } = req.user;
        const identity = userId ? { _id: userId, email, username } : { email, username };
        const userFindOne = await User.findOne(identity).select(
            '-password -token -sessionVersion -resetPasswordToken -resetPasswordExpires'
        );

        if (!userFindOne) {
            return res.status(404).json({ message: 'User not found' });
        }

        res.json(userFindOne);
    } catch (error) {
        log.error('userGetMe', error);
        res.status(400).json({ message: error.message });
    }
}

async function userAdminCreate(req, res) {
    try {
        const { email, username, password, allow, allowedRooms, subscriptionType, subscriptionExpiresAt } = req.body;
        if (!email || !username || !password) {
            return res.status(400).json({ message: 'Email, username, and password are required' });
        }
        const normalizedSubscriptionType = subscriptionType === 'none' ? null : subscriptionType || null;
        if (normalizedSubscriptionType && !['monthly', 'yearly', 'lifetime'].includes(normalizedSubscriptionType)) {
            return res.status(400).json({ message: 'Invalid subscription type' });
        }

        let normalizedSubscriptionExpiry = null;
        if (['monthly', 'yearly'].includes(normalizedSubscriptionType)) {
            normalizedSubscriptionExpiry = new Date(subscriptionExpiresAt);
            if (Number.isNaN(normalizedSubscriptionExpiry.getTime()) || normalizedSubscriptionExpiry <= new Date()) {
                return res.status(400).json({ message: 'A future expiry date is required for recurring plans' });
            }
        }
        const userFindOne = await User.findOne({ email: email, username: username });
        if (!Object.is(userFindOne, null) && Object.keys(userFindOne).length > 0) {
            return res.status(409).json({ message: 'User already exist!' });
        }
        const usernameError = await getUsernameError(username, email);
        if (usernameError) return res.status(409).json(usernameError);
        log.debug('Admin creating user directly (skip email verification)');
        const isUserAdmin = await utils.isAdmin(email, username, password);
        const encryptedPassword = await bcrypt.hash(password, 10);
        const userData = new User({
            email: email,
            username: username,
            password: encryptedPassword,
            role: isUserAdmin ? 'admin' : 'guest',
            active: true,
            allow: Array.isArray(allow) && allow.length ? allow : ['ALL'],
            allowedRooms: Array.isArray(allowedRooms) && allowedRooms.length ? allowedRooms : ['*'],
            subscriptionType: normalizedSubscriptionType,
            subscriptionStatus: normalizedSubscriptionType ? 'active' : null,
            subscriptionExpiresAt: normalizedSubscriptionExpiry,
            createdAt: new Date().toISOString(),
        });
        const userSaveData = await userData.save();
        log.debug('Admin user create OK', { userId: String(userSaveData._id), email });
        const safeUser = toSafeUser(userSaveData);
        delete safeUser.stripeCustomerId;
        delete safeUser.stripeSubscriptionId;
        res.status(201).json(safeUser);
    } catch (error) {
        log.error('userAdminCreate', error);
        res.status(400).json({ message: error.message });
    }
}

async function sendInvitation(req, res) {
    try {
        const { email, username } = req.body;
        if (!email || !username) {
            return res.status(400).json({ message: 'Email and username are required' });
        }

        const user = await User.findOne({ email: email.toLowerCase(), username });
        if (!user) return res.status(404).json({ message: 'User not found' });

        const previousSetup = {
            token: user.resetPasswordToken,
            expires: user.resetPasswordExpires,
            pending: user.accountSetupPending === true,
        };
        const setupToken = crypto.randomBytes(32).toString('hex');
        user.resetPasswordToken = crypto.createHash('sha256').update(setupToken).digest('hex');
        user.resetPasswordExpires = Date.now() + 3600000;
        user.accountSetupPending = true;
        await user.save();

        const setupUrl = `${process.env.SERVER_URL}/password-reset?token=${setupToken}&setup=1`;
        log.debug('Sending invitation email', { email, username });
        try {
            await nodemailer.sendInvitationEmail(username, email, setupUrl);
        } catch (emailError) {
            user.resetPasswordToken = previousSetup.token;
            user.resetPasswordExpires = previousSetup.expires;
            user.accountSetupPending = previousSetup.pending;
            await user.save();
            throw emailError;
        }
        res.status(200).json({ message: 'Secure account invitation sent successfully' });
    } catch (error) {
        log.error('sendInvitation', error);
        res.status(400).json({ message: 'Unable to send the account invitation' });
    }
}

function sanitizeImportedUser(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { error: 'Invalid user record' };

    const user = {};
    const isEmpty = (value) => value === undefined || value === null;

    if (!isEmpty(raw._id)) {
        if (typeof raw._id !== 'string' || !OBJECT_ID_REGEX.test(raw._id)) return { error: 'Invalid _id' };
        user._id = raw._id;
    }

    const email = typeof raw.email === 'string' ? raw.email.trim() : '';
    if (!email || utils.isValidEmail(email) !== true) return { error: 'Invalid email' };
    user.email = email;

    const username = typeof raw.username === 'string' ? raw.username.trim() : '';
    if (!username || username.length > 100) return { error: 'Invalid username' };
    user.username = username;

    if (!isEmpty(raw.password)) {
        // Only bcrypt hashes are accepted so a backup can never inject a plaintext password.
        if (typeof raw.password !== 'string' || !BCRYPT_HASH_REGEX.test(raw.password)) {
            return { error: 'Invalid password hash' };
        }
        user.password = raw.password;
    }

    const role = isEmpty(raw.role) ? 'guest' : raw.role;
    if (!IMPORT_ROLES.includes(role)) return { error: 'Invalid role' };
    user.role = role;

    for (const field of ['allow', 'allowedRooms', 'revokedLifetimePaymentIntentIds']) {
        if (isEmpty(raw[field])) continue;
        if (!Array.isArray(raw[field]) || !raw[field].every((item) => typeof item === 'string')) {
            return { error: `Invalid ${field}` };
        }
        user[field] = raw[field];
    }

    for (const field of ['active', 'accountSetupPending', 'subscriptionCancelAtPeriodEnd']) {
        if (isEmpty(raw[field])) continue;
        if (typeof raw[field] !== 'boolean') return { error: `Invalid ${field}` };
        user[field] = raw[field];
    }

    for (const [field, allowed] of [
        ['subscriptionType', IMPORT_SUBSCRIPTION_TYPES],
        ['subscriptionStatus', IMPORT_SUBSCRIPTION_STATUSES],
    ]) {
        if (raw[field] === undefined) continue;
        if (raw[field] !== null && !allowed.includes(raw[field])) return { error: `Invalid ${field}` };
        user[field] = raw[field];
    }

    for (const field of IMPORT_STRIPE_ID_FIELDS) {
        if (isEmpty(raw[field])) continue;
        if (typeof raw[field] !== 'string' || !raw[field].trim()) return { error: `Invalid ${field}` };
        user[field] = raw[field].trim();
    }

    for (const field of ['termsVersion', 'privacyPolicyVersion']) {
        if (raw[field] === undefined) continue;
        if (raw[field] !== null && typeof raw[field] !== 'string') return { error: `Invalid ${field}` };
        user[field] = raw[field];
    }

    for (const field of ['subscriptionExpiresAt', 'termsAcceptedAt', 'createdAt', 'updatedAt']) {
        if (isEmpty(raw[field])) continue;
        const date = typeof raw[field] === 'string' ? new Date(raw[field]) : null;
        if (!date || Number.isNaN(date.getTime())) return { error: `Invalid ${field}` };
        user[field] = date;
    }

    return { user };
}

function parseUsersBackup(backup) {
    if (!backup || typeof backup !== 'object' || Array.isArray(backup)) {
        return { error: 'Invalid backup file' };
    }
    if (backup.format !== USERS_BACKUP_FORMAT) {
        return { error: 'This file is not a MiroTalk users backup' };
    }
    if (backup.schemaVersion !== USERS_BACKUP_SCHEMA_VERSION) {
        return { error: 'Unsupported backup schema version' };
    }
    if (!Array.isArray(backup.users) || backup.users.length === 0) {
        return { error: 'The backup does not contain any users' };
    }
    if (backup.users.length > USERS_IMPORT_MAX) {
        return { error: `A backup can contain at most ${USERS_IMPORT_MAX} users` };
    }
    return { users: backup.users };
}

async function userExport(req, res) {
    try {
        const users = await User.find().select(USERS_BACKUP_EXCLUDED_FIELDS).sort({ createdAt: 1 }).lean();
        log.info('Users backup exported', { by: req.user?.email, count: users.length });
        res.setHeader('Cache-Control', 'no-store');
        res.json({
            format: USERS_BACKUP_FORMAT,
            schemaVersion: USERS_BACKUP_SCHEMA_VERSION,
            appVersion: APP_VERSION,
            exportedAt: new Date().toISOString(),
            count: users.length,
            users,
        });
    } catch (error) {
        log.error('userExport', error);
        res.status(400).json({ message: 'Unable to export users' });
    }
}

async function userImport(req, res) {
    try {
        const { backup, dryRun } = req.body || {};
        const parsed = parseUsersBackup(backup);
        if (parsed.error) return res.status(400).json({ message: parsed.error });

        const existingUsers = await User.find()
            .select(['_id', 'email', ...IMPORT_STRIPE_ID_FIELDS].join(' '))
            .lean();
        const takenEmails = new Set(existingUsers.map((user) => String(user.email || '').toLowerCase()));
        const takenIds = new Set(existingUsers.map((user) => String(user._id)));
        const takenStripeIds = new Set(
            existingUsers.flatMap((user) => IMPORT_STRIPE_ID_FIELDS.map((field) => user[field]).filter(Boolean))
        );

        const toCreate = [];
        const skipped = [];
        const invalid = [];

        parsed.users.forEach((raw, index) => {
            const { user, error } = sanitizeImportedUser(raw);
            if (error) {
                invalid.push({ index, email: typeof raw?.email === 'string' ? raw.email : null, reason: error });
                return;
            }
            const emailKey = user.email.toLowerCase();
            const stripeIds = IMPORT_STRIPE_ID_FIELDS.map((field) => user[field]).filter(Boolean);
            let reason = null;
            if (takenEmails.has(emailKey)) reason = 'Email already exists';
            else if (user._id && takenIds.has(user._id.toLowerCase())) reason = 'User ID already exists';
            else if (stripeIds.some((id) => takenStripeIds.has(id))) {
                reason = 'Stripe billing is already linked to another user';
            }
            if (reason) {
                skipped.push({ index, email: user.email, reason });
                return;
            }
            takenEmails.add(emailKey);
            if (user._id) takenIds.add(user._id.toLowerCase());
            stripeIds.forEach((id) => takenStripeIds.add(id));
            toCreate.push(user);
        });

        const hasStripeLink = (user) => IMPORT_STRIPE_ID_FIELDS.some((field) => !!user[field]);
        let created = 0;
        let failed = 0;
        let stripeSyncIds = [];
        if (dryRun !== true && toCreate.length > 0) {
            let insertedDocs;
            try {
                insertedDocs = await User.insertMany(toCreate, { ordered: false });
            } catch (insertError) {
                if (!Array.isArray(insertError.insertedDocs)) throw insertError;
                insertedDocs = insertError.insertedDocs;
                log.error('userImport partial insert', insertError);
            }
            created = insertedDocs.length;
            stripeSyncIds = insertedDocs.filter(hasStripeLink).map((doc) => String(doc._id));
            failed = toCreate.length - created;
            log.info('Users backup imported', {
                by: req.user?.email,
                created,
                failed,
                skipped: skipped.length,
                invalid: invalid.length,
            });
        }

        res.json({
            dryRun: dryRun === true,
            total: parsed.users.length,
            toCreate: toCreate.length,
            created,
            failed,
            skippedCount: skipped.length,
            invalidCount: invalid.length,
            stripeLinkedCount: dryRun === true ? toCreate.filter(hasStripeLink).length : stripeSyncIds.length,
            stripeSyncAvailable: stripeLib.isEnabled(),
            stripeSyncIds,
            skipped: skipped.slice(0, USERS_IMPORT_REPORT_LIMIT),
            invalid: invalid.slice(0, USERS_IMPORT_REPORT_LIMIT),
        });
    } catch (error) {
        log.error('userImport', error);
        res.status(400).json({ message: 'Unable to import users' });
    }
}

module.exports = {
    userCreate,
    userAdminCreate,
    userLogin,
    userDemoConfig,
    userIsAuth,
    userRoomsAllowed,
    userIsRoomAllowed,
    userConfirmation,
    userResendConfirmation,
    userGetAll,
    userGet,
    userGetMe,
    userUpdate,
    userDelete,
    userDeleteRegularUsers,
    userExport,
    userImport,
    sendInvitation,
};
