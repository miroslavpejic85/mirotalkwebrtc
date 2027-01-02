'use strict';

require('dotenv').config();

const mongoose = require('mongoose');
const express = require('express');
const auth = require('./middleware/auth');
const { isOidcEnabled, getOidcAuth, oidcHostGuard, requiresAuth } = require('./middleware/oidc');
const url = require('./middleware/url');
const { securityHeaders } = require('./middleware/securityHeaders');
const { applyEmbedHeaders } = require('./middleware/embedHeaders');
const HtmlInjector = require('./middleware/htmlInjector');
const corsOptions = require('./config/cors');
const trustProxy = require('./config/trustProxy');
const cors = require('cors');
const compression = require('compression');
const api = require('./routes/api');
const room = require('./routes/room');
const sms = require('./routes/sms');
const token = require('./routes/token');
const users = require('./routes/users');
const password = require('./routes/password');
const dashboard = require('./routes/dashboard');
const booking = require('./routes/booking');
const events = require('./routes/events');
const locales = require('./routes/locales');
const health = require('./routes/health');
const oidc = require('./routes/oidc');
const stripe = require('./routes/stripe');
const webhookRoutes = require('./routes/webhooks');
const controllersStripe = require('./controllers/stripe');
const { getPageTheme } = require('./controllers/bookings');
const { getEventPageTheme } = require('./controllers/events');
const { getRegistrationPageTheme } = require('./controllers/eventRegistrations');
const { requireSubscription } = require('./middleware/saas');
const config = require('./config');
const ngrok = require('./common/ngrok');
const sentry = require('./common/sentry');
const logs = require('./common/logs');
const emailQueue = require('./lib/emailQueue');
const recurringInvitations = require('./lib/recurringInvitations');
const roomReminders = require('./lib/roomReminders');
const bookingReminders = require('./lib/bookingReminders');
const eventReminders = require('./lib/eventReminders');
const webhooks = require('./lib/webhooks');
const { createShutdown } = require('./lib/shutdown');
const path = require('path');
const packageJson = require('../package.json');
const cookieParser = require('cookie-parser');
const { clearAuthCookie, getAuthToken } = require('./common/authCookie');
const { revokeSession } = require('./common/loginSession');
const { findUnsafeSecrets, hasDefaultMongoPassword } = require('./common/secrets');

const log = new logs('Server');

const apiPath = '/api/v1';

sentry.start(); // Start sentry (optional)

const SERVER_HOST = process.env.SERVER_HOST;
const SERVER_PORT = process.env.SERVER_PORT;
const SERVER_URL = process.env.SERVER_URL;
const MONGO_URL = process.env.MONGO_URL;
const MONGO_DATABASE = process.env.MONGO_DATABASE;
const NODE_ENV = process.env.NODE_ENV || 'development';

// Mandatory params to make this server up and running

if (!SERVER_HOST || !SERVER_PORT || !SERVER_URL || !MONGO_URL || !MONGO_DATABASE) {
    log.error('Invalid or missing .env file');
    process.exit(1);
}

const unsafeSecrets = findUnsafeSecrets();
if (unsafeSecrets.length > 0) {
    log.error(
        `Refusing to start: ${unsafeSecrets.join(', ')} missing or still set to the public default value. ` +
            'Set a private value in .env, for example the output of: openssl rand -hex 32 (see https://docs.mirotalk.com/mirotalk-web/self-hosting/#the-app-refuses-to-start-because-of-default-secrets)'
    );
    process.exit(1);
}
if (hasDefaultMongoPassword()) {
    log.warn(
        'MongoDB uses the public default password: change it and keep its port private (see https://docs.mirotalk.com/mirotalk-web/self-hosting/#mongodb-password-and-port)'
    );
}

const home = SERVER_URL;
const apiDocs = home + apiPath + '/docs';

const frontendDir = path.join(__dirname, '../', 'frontend');

const login = path.join(__dirname, '../', 'frontend/html/home.html');
const client = path.join(__dirname, '../', 'frontend/html/client.html');
const passwordForgot = path.join(__dirname, '../', 'frontend/html/password-forgot.html');
const passwordReset = path.join(__dirname, '../', 'frontend/html/password-reset.html');
const confirmation = path.join(__dirname, '../', 'frontend/html/confirmation.html');
const pricing = path.join(__dirname, '../', 'frontend/html/pricing.html');
const privacy = path.join(__dirname, '../', 'frontend/html/privacy.html');
const terms = path.join(__dirname, '../', 'frontend/html/terms.html');
const bookingPage = path.join(__dirname, '../', 'frontend/html/booking.html');
const eventPage = path.join(__dirname, '../', 'frontend/html/event.html');

// File to cache and inject custom HTML data like OG tags and any other elements.
const filesPath = [
    login,
    client,
    passwordForgot,
    passwordReset,
    confirmation,
    pricing,
    privacy,
    terms,
    bookingPage,
    eventPage,
];
const htmlInjector = new HtmlInjector(filesPath, config || null);

mongoose.set('strictQuery', true);

let server = null;

mongoose
    .connect(MONGO_URL, { dbName: MONGO_DATABASE })
    .then(() => {
        // Start the server-side email invitation worker (no-op when the feature flag is off).
        emailQueue.start();
        // Start the weekly recurring invitation scheduler (no-op when disabled).
        recurringInvitations.start();
        // Start the one-shot room reminder scheduler (no-op when disabled).
        roomReminders.start();
        // Start the public booking reminder scheduler (no-op when disabled).
        bookingReminders.start();
        // Start the event registration reminder scheduler (no-op when disabled).
        eventReminders.start();
        // Start sending bookings and registrations to the webhooks of the hosts.
        webhooks.start();

        const app = express();

        app.set('trust proxy', trustProxy());

        app.use(securityHeaders(() => htmlInjector.pages, config.ANALYTICS?.scriptUrl)); // CSP, HSTS, Referrer-Policy, ...
        app.use(applyEmbedHeaders); // Apply iframe embedding restrictions (CSP frame-ancestors / X-Frame-Options)
        app.use(cors(corsOptions()));
        app.use(compression());
        app.use(express.static(frontendDir));
        app.use('/locales', locales);
        app.use('/health', health);

        // Stripe webhook needs the raw request body to verify the signature,
        // so it must be registered before the JSON body parser below.
        app.post('/api/stripe/webhook', express.raw({ type: 'application/json' }), (req, res) => {
            controllersStripe.handleWebhook(req, res);
        });

        app.use(express.urlencoded({ extended: true, limit: '10kb' }));
        // Room for long descriptions, questions and answers: one character can take 3 bytes or more.
        const jsonParser = express.json({ limit: '50kb' });
        const usersImportPath = `${apiPath}${users.USERS_IMPORT_PATH}`;
        // The users backup import parses its larger body in its own route, after admin auth.
        app.use((req, res, next) => (req.path === usersImportPath ? next() : jsonParser(req, res, next)));
        app.use(cookieParser());

        // OIDC middleware (when enabled, handles /login, /logout, /callback routes)
        const oidcAuth = getOidcAuth();
        if (oidcAuth) {
            app.use(oidcHostGuard);
            app.use(oidcAuth);
            log.debug('OIDC authentication enabled');
        }

        // Logs requests
        app.use(url, (req, res, next) => {
            // Passwords and tokens are masked by the logger; `code` is a two-factor or backup code here.
            const body = { ...req.body };
            if (body.code) body.code = '***';
            log.debug('New request:', {
                headers: req.headers,
                body,
                method: req.method,
                path: req.originalUrl,
            });
            next();
        });

        app.use(apiPath, api);
        app.use(apiPath, room);
        app.use(apiPath, sms);
        app.use(apiPath, token);
        app.use(apiPath, users);
        app.use(apiPath, password);
        app.use(apiPath, dashboard);
        app.use(apiPath, booking);
        app.use(apiPath, events);
        app.use(apiPath, stripe);
        app.use(apiPath, webhookRoutes);
        app.use('/oidc', oidc);

        app.get('/logout', async (req, res) => {
            try {
                await revokeSession(getAuthToken(req));
            } catch (error) {
                log.error('Unable to revoke the session on logout', error);
            }
            clearAuthCookie(res);
            res.redirect('/');
        });

        if (isOidcEnabled()) {
            // OIDC mode: redirect home to /client (OIDC middleware handles login redirect)
            app.get('/', (req, res) => {
                res.redirect('/client');
            });
            app.get('/client', requiresAuth(), auth, requireSubscription, (req, res) => {
                htmlInjector.injectHtml(client, res);
            });
        } else {
            // Standard mode: show login page, or send an already signed-in user to their workspace.
            // ?signup=1 stays on the page so a signed-in demo visitor can still create their own account.
            app.get('/', async (req, res) => {
                if (req.query.signup !== '1' && (await auth.getSignedInUser(req))) {
                    const plan = ['monthly', 'yearly', 'lifetime'].includes(req.query.plan) ? req.query.plan : null;
                    return res.redirect(plan ? `/client?plan=${plan}` : '/client');
                }
                htmlInjector.injectHtml(login, res);
            });
            app.get('/client', auth, requireSubscription, (req, res) => {
                htmlInjector.injectHtml(client, res);
            });
        }

        app.get('/pricing', (req, res) => {
            htmlInjector.injectHtml(pricing, res);
        });

        app.get('/privacy', (req, res) => {
            htmlInjector.injectHtml(privacy, res);
        });

        app.get('/terms', (req, res) => {
            htmlInjector.injectHtml(terms, res);
        });

        app.get('/password-forgot', (req, res) => {
            htmlInjector.injectHtml(passwordForgot, res);
        });

        app.get('/password-reset', (req, res) => {
            htmlInjector.injectHtml(passwordReset, res);
        });

        app.get('/confirmation', (req, res) => {
            htmlInjector.injectHtml(confirmation, res);
        });

        const sendBookingPage = async (req, res) => {
            htmlInjector.injectHtml(bookingPage, res, { APP_BOOKING_THEME: await getPageTheme(req.params) });
        };

        app.get('/book/cancel/:token', sendBookingPage);

        app.get('/book/:slug', sendBookingPage);

        app.get('/book/:slug/:type', sendBookingPage);

        app.get('/event/registration/:token', async (req, res) => {
            htmlInjector.injectHtml(eventPage, res, {
                APP_EVENT_THEME: await getRegistrationPageTheme(req.params.token),
            });
        });

        app.get('/event/:slug', async (req, res) => {
            htmlInjector.injectHtml(eventPage, res, { APP_EVENT_THEME: await getEventPageTheme(req.params.slug) });
        });

        app.get('/config', isOidcEnabled() ? requiresAuth() : auth, (req, res) => {
            log.debug('Send config', config);
            res.status(200).json(config);
        });

        app.get('/app-config', (req, res) => {
            log.debug('Send app-config', config.App);
            res.status(200).json({
                app: config.App,
                analytics: config.ANALYTICS,
                legal: {
                    policyVersion: config.LEGAL.policyVersion,
                },
                saas: {
                    enabled: config?.SAAS?.enabled,
                    promo: config?.SAAS?.promo,
                },
            });
        });

        app.use((req, res) => {
            res.status(404).json({ message: 'Page not found' });
        });

        // Global error handler for URIError and other errors
        app.use((err, req, res, next) => {
            if (err instanceof URIError) {
                log.warn('Malformed URI detected', {
                    url: req.url,
                    error: err.message,
                });
                return res.status(400).send({ status: 400, message: 'Invalid URL encoding' });
            }
            if (err.type === 'entity.too.large') {
                log.warn('Request body too large', { url: req.url, limit: err.limit });
                return res.status(413).send({ status: 413, message: 'Request body is too large' });
            }
            // Handle other errors
            log.error('Unhandled error', {
                url: req.url,
                error: err.message,
                stack: err.stack,
            });
            res.status(500).send({ status: 500, message: 'Internal server error' });
        });

        server = app.listen(SERVER_PORT, null, () => {
            if (ngrok.enabled()) {
                ngrok.start();
            } else {
                log.info('Server', {
                    cors: corsOptions(),
                    home: home,
                    apiDocs: apiDocs,
                    environment: NODE_ENV,
                    nodeVersion: process.versions.node,
                    app_version: packageJson.version,
                });
            }
        });

        // Handle client errors (malformed/incomplete HTTP requests) gracefully
        server.on('clientError', (err, socket) => {
            err.code?.startsWith('HPE_') || err.message?.startsWith('Parse Error')
                ? log.warn('Client HTTP parse error', { error: err.message, code: err.code })
                : log.warn('Client connection error', { error: err.message, code: err.code });
            if (socket && !socket.destroyed && socket.writable) {
                socket.end('HTTP/1.1 400 Bad Request\r\n\r\n');
            }
        });
    })
    .catch((err) => log.error('Mongoose init connection error: ' + err));

mongoose.connection.on('connected', () => {
    log.debug('Mongoose connection open to:', { url: MONGO_URL, db: MONGO_DATABASE });
});

mongoose.connection.on('error', (err) => {
    log.error('Mongoose connection error:', { error: err, url: MONGO_URL, db: MONGO_DATABASE });
});

mongoose.connection.on('disconnected', () => {
    log.debug('Mongoose connection disconnected');
});

const shutdown = createShutdown({
    getServer: () => server,
    jobs: [emailQueue, recurringInvitations, roomReminders, bookingReminders, eventReminders, webhooks],
    closeDatabase: () => mongoose.connection.close(),
});

process.on('SIGTERM', shutdown); // docker stop
process.on('SIGINT', shutdown); // Ctrl+C
