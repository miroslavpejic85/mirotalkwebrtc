'use strict';

// Two-way sync between public bookings and the host's Google Calendar / Microsoft 365 (Outlook) calendar:
// - busy times from the connected calendar are removed from the public booking slots;
// - confirmed bookings are written to the connected calendar and removed again when canceled.
// Provider failures never block the booking page: they are logged and shown on the connection as lastError.

const crypto = require('crypto');
const axios = require('axios');
const Booking = require('../models/booking');
const CalendarConnection = require('../models/calendarConnection');
const { encryptPayload, decryptPayload } = require('../common/tokenPayload');
const logs = require('../common/logs');

const log = new logs('CalendarSync');

const TOKEN_CONTEXT = 'mirotalkwebrtc:calendar-tokens';
const STATE_CONTEXT = 'mirotalkwebrtc:calendar-oauth-state';
const STATE_TTL_MS = 10 * 60000;
const REQUEST_TIMEOUT_MS = 8000;
const TOKEN_EXPIRY_MARGIN_MS = 60000;
const BUSY_CACHE_TTL_MS = 60000;
const BUSY_CACHE_MAX = 500;
const MICROSOFT_MAX_PAGES = 10;
const GRAPH = 'https://graph.microsoft.com/v1.0';
const GOOGLE_CALENDAR = 'https://www.googleapis.com/calendar/v3';

const busyCache = new Map();
let http = (options) => axios({ timeout: REQUEST_TIMEOUT_MS, ...options });

function bearer(accessToken) {
    return { Authorization: `Bearer ${accessToken}` };
}

const PROVIDERS = {
    google: {
        label: 'Google Calendar',
        clientId: () => process.env.CALENDAR_SYNC_GOOGLE_CLIENT_ID,
        clientSecret: () => process.env.CALENDAR_SYNC_GOOGLE_CLIENT_SECRET,
        authorizeUrl: () => 'https://accounts.google.com/o/oauth2/v2/auth',
        tokenUrl: () => 'https://oauth2.googleapis.com/token',
        scope: 'openid email https://www.googleapis.com/auth/calendar.freebusy https://www.googleapis.com/auth/calendar.events',
        // prompt=consent guarantees a refresh token even when the user connected before.
        authorizeParams: { access_type: 'offline', prompt: 'consent', include_granted_scopes: 'true' },
        refreshParams: {},

        async fetchAccountEmail(accessToken) {
            const { data } = await http({
                method: 'GET',
                url: 'https://openidconnect.googleapis.com/v1/userinfo',
                headers: bearer(accessToken),
            });
            return data?.email || '';
        },

        async listBusy(accessToken, from, to) {
            const { data } = await http({
                method: 'POST',
                url: `${GOOGLE_CALENDAR}/freeBusy`,
                headers: bearer(accessToken),
                data: { timeMin: from.toISOString(), timeMax: to.toISOString(), items: [{ id: 'primary' }] },
            });
            const calendar = data?.calendars?.primary;
            if (!calendar) throw new Error('Primary calendar not returned');
            if (calendar.errors?.length) throw new Error(`Calendar error: ${calendar.errors[0].reason}`);
            return (calendar.busy || []).map((item) => ({ start: item.start, end: item.end }));
        },

        async createEvent(accessToken, event) {
            const { data } = await http({
                method: 'POST',
                url: `${GOOGLE_CALENDAR}/calendars/primary/events?sendUpdates=none`,
                headers: bearer(accessToken),
                data: {
                    summary: event.title,
                    description: event.description,
                    location: event.location,
                    start: { dateTime: event.startAt.toISOString() },
                    end: { dateTime: event.endAt.toISOString() },
                },
            });
            return data.id;
        },

        async deleteEvent(accessToken, eventId) {
            await http({
                method: 'DELETE',
                url: `${GOOGLE_CALENDAR}/calendars/primary/events/${encodeURIComponent(eventId)}?sendUpdates=none`,
                headers: bearer(accessToken),
            });
        },

        async revoke(refreshToken) {
            await http({
                method: 'POST',
                url: 'https://oauth2.googleapis.com/revoke',
                headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                data: new URLSearchParams({ token: refreshToken }).toString(),
            });
        },
    },

    microsoft: {
        label: 'Outlook Calendar',
        clientId: () => process.env.CALENDAR_SYNC_MICROSOFT_CLIENT_ID,
        clientSecret: () => process.env.CALENDAR_SYNC_MICROSOFT_CLIENT_SECRET,
        authorizeUrl: () => `https://login.microsoftonline.com/${microsoftTenant()}/oauth2/v2.0/authorize`,
        tokenUrl: () => `https://login.microsoftonline.com/${microsoftTenant()}/oauth2/v2.0/token`,
        scope: 'offline_access openid email User.Read Calendars.ReadWrite',
        authorizeParams: { response_mode: 'query', prompt: 'select_account' },
        refreshParams: { scope: 'offline_access openid email User.Read Calendars.ReadWrite' },

        async fetchAccountEmail(accessToken) {
            const { data } = await http({
                method: 'GET',
                url: `${GRAPH}/me?$select=mail,userPrincipalName`,
                headers: bearer(accessToken),
            });
            return data?.mail || data?.userPrincipalName || '';
        },

        async listBusy(accessToken, from, to) {
            const params = new URLSearchParams({
                startDateTime: from.toISOString(),
                endDateTime: to.toISOString(),
                $select: 'start,end,showAs,isCancelled',
                $top: '200',
            });
            let url = `${GRAPH}/me/calendarView?${params}`;
            const busy = [];
            for (let page = 0; url && page < MICROSOFT_MAX_PAGES; page++) {
                const { data } = await http({
                    method: 'GET',
                    url,
                    headers: { ...bearer(accessToken), Prefer: 'outlook.timezone="UTC"' },
                });
                for (const item of data?.value || []) {
                    if (item.isCancelled || item.showAs === 'free' || item.showAs === 'workingElsewhere') continue;
                    busy.push({ start: graphUtc(item.start), end: graphUtc(item.end) });
                }
                url = data?.['@odata.nextLink'];
            }
            return busy;
        },

        async createEvent(accessToken, event) {
            const { data } = await http({
                method: 'POST',
                url: `${GRAPH}/me/events`,
                headers: bearer(accessToken),
                data: {
                    subject: event.title,
                    body: { contentType: 'text', content: event.description },
                    location: { displayName: event.location },
                    start: { dateTime: event.startAt.toISOString().replace('Z', ''), timeZone: 'UTC' },
                    end: { dateTime: event.endAt.toISOString().replace('Z', ''), timeZone: 'UTC' },
                },
            });
            return data.id;
        },

        async deleteEvent(accessToken, eventId) {
            await http({
                method: 'DELETE',
                url: `${GRAPH}/me/events/${encodeURIComponent(eventId)}`,
                headers: bearer(accessToken),
            });
        },
    },
};

function microsoftTenant() {
    return encodeURIComponent(process.env.CALENDAR_SYNC_MICROSOFT_TENANT || 'common');
}

// Graph returns "2026-12-14T09:00:00.0000000" when the UTC timezone preference is applied.
function graphUtc(value) {
    const dateTime = String(value?.dateTime || '');
    return /[zZ]|[+-]\d{2}:\d{2}$/.test(dateTime) ? dateTime : `${dateTime}Z`;
}

function encryptionKey() {
    return process.env.CALENDAR_SYNC_ENCRYPTION_KEY || process.env.JWT_KEY;
}

function encrypt(value) {
    return encryptPayload(value, encryptionKey(), TOKEN_CONTEXT);
}

function decrypt(value) {
    return decryptPayload(value, encryptionKey(), TOKEN_CONTEXT);
}

function getProvider(provider) {
    return Object.prototype.hasOwnProperty.call(PROVIDERS, provider) ? PROVIDERS[provider] : null;
}

function isProviderAvailable(provider) {
    const definition = getProvider(provider);
    return !!(definition && definition.clientId() && definition.clientSecret() && encryptionKey());
}

function redirectUri(provider) {
    const serverUrl = String(process.env.SERVER_URL || '').replace(/\/$/, '');
    return `${serverUrl}/api/v1/booking/calendars/${provider}/callback`;
}

function describeError(error) {
    const data = error?.response?.data;
    const message =
        data?.error_description ||
        data?.error?.message ||
        (typeof data?.error === 'string' ? data.error : '') ||
        error?.message ||
        'Calendar request failed';
    return String(message).slice(0, 300);
}

function isRevokedGrant(error) {
    return error?.response?.data?.error === 'invalid_grant';
}

function isMissingEvent(error) {
    return [404, 410].includes(error?.response?.status);
}

// The state is encrypted and bound to a nonce cookie, so the callback only links a calendar
// for the browser (and user) that started the flow.
function createAuthorization(provider, userId) {
    const definition = getProvider(provider);
    if (!definition || !isProviderAvailable(provider)) throw new Error('Calendar provider is not configured');
    const nonce = crypto.randomBytes(16).toString('hex');
    const state = encryptPayload(
        JSON.stringify({ u: String(userId), p: provider, n: nonce, e: Date.now() + STATE_TTL_MS }),
        encryptionKey(),
        STATE_CONTEXT
    );
    const params = new URLSearchParams({
        client_id: definition.clientId(),
        redirect_uri: redirectUri(provider),
        response_type: 'code',
        scope: definition.scope,
        state,
        ...definition.authorizeParams,
    });
    return { url: `${definition.authorizeUrl()}?${params}`, nonce, maxAge: STATE_TTL_MS };
}

function verifyState(state, provider, cookieNonce) {
    try {
        const payload = JSON.parse(decryptPayload(String(state || ''), encryptionKey(), STATE_CONTEXT));
        if (payload.p !== provider || !(payload.e > Date.now()) || !payload.u) return null;
        const expected = Buffer.from(String(payload.n || ''));
        const received = Buffer.from(String(cookieNonce || ''));
        if (expected.length === 0 || expected.length !== received.length) return null;
        return crypto.timingSafeEqual(expected, received) ? payload.u : null;
    } catch (_) {
        return null;
    }
}

async function requestToken(provider, params) {
    const definition = getProvider(provider);
    const { data } = await http({
        method: 'POST',
        url: definition.tokenUrl(),
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        data: new URLSearchParams({
            client_id: definition.clientId(),
            client_secret: definition.clientSecret(),
            ...params,
        }).toString(),
    });
    if (!data?.access_token) throw new Error('Token response did not include an access token');
    return data;
}

function tokenExpiry(token) {
    return new Date(Date.now() + (Number(token.expires_in) || 3600) * 1000);
}

async function completeAuthorization(provider, code, userId) {
    const definition = getProvider(provider);
    const token = await requestToken(provider, {
        grant_type: 'authorization_code',
        code: String(code),
        redirect_uri: redirectUri(provider),
    });
    if (!token.refresh_token) throw new Error('Offline access was not granted');
    const accountEmail = String((await definition.fetchAccountEmail(token.access_token)) || '').slice(0, 254);
    return CalendarConnection.findOneAndUpdate(
        { userId: String(userId), provider },
        {
            $set: {
                accountEmail,
                refreshToken: encrypt(token.refresh_token),
                accessToken: encrypt(token.access_token),
                accessTokenExpiresAt: tokenExpiry(token),
                status: 'active',
                lastError: '',
            },
            $setOnInsert: { checkConflicts: true, addBookings: true },
        },
        { upsert: true, returnDocument: 'after', runValidators: true }
    );
}

async function markError(connection, message) {
    connection.status = 'error';
    connection.lastError = String(message).slice(0, 300);
    await CalendarConnection.updateOne(
        { _id: connection._id },
        { $set: { status: 'error', lastError: String(message).slice(0, 300) } }
    ).catch(() => {});
}

async function markHealthy(connection) {
    connection.status = 'active';
    connection.lastError = '';
    await CalendarConnection.updateOne(
        { _id: connection._id },
        { $set: { status: 'active', lastError: '', lastSyncedAt: new Date() } }
    ).catch(() => {});
}

function decryptStoredToken(value) {
    try {
        return decrypt(value);
    } catch (error) {
        // Encryption key changed or the stored value is corrupt: only a new authorization can fix it.
        error.reconnectRequired = true;
        throw error;
    }
}

async function getAccessToken(connection) {
    const expiresAt = connection.accessTokenExpiresAt ? new Date(connection.accessTokenExpiresAt).getTime() : 0;
    if (connection.accessToken && expiresAt - TOKEN_EXPIRY_MARGIN_MS > Date.now()) {
        return decryptStoredToken(connection.accessToken);
    }
    let token;
    try {
        token = await requestToken(connection.provider, {
            grant_type: 'refresh_token',
            refresh_token: decryptStoredToken(connection.refreshToken),
            ...getProvider(connection.provider).refreshParams,
        });
    } catch (error) {
        if (isRevokedGrant(error)) error.reconnectRequired = true;
        throw error;
    }
    const update = { accessToken: encrypt(token.access_token), accessTokenExpiresAt: tokenExpiry(token) };
    // Microsoft rotates refresh tokens; Google keeps the original one.
    if (token.refresh_token) update.refreshToken = encrypt(token.refresh_token);
    await CalendarConnection.updateOne({ _id: connection._id }, { $set: update });
    Object.assign(connection, update);
    return token.access_token;
}

function connectionErrorMessage(error) {
    return error?.reconnectRequired ? 'Calendar access expired or was revoked. Reconnect it.' : describeError(error);
}

function loadConnections(filter) {
    return CalendarConnection.find(filter).select('+refreshToken +accessToken');
}

function readCachedBusy(key) {
    const cached = busyCache.get(key);
    if (!cached) return null;
    if (cached.expiresAt > Date.now()) return cached.value;
    busyCache.delete(key);
    return null;
}

function writeCachedBusy(key, value) {
    if (busyCache.size >= BUSY_CACHE_MAX) busyCache.delete(busyCache.keys().next().value);
    busyCache.set(key, { value, expiresAt: Date.now() + BUSY_CACHE_TTL_MS });
}

async function busyForConnection(connection, from, to, fresh) {
    if (!isProviderAvailable(connection.provider)) return [];
    const key = `${connection._id}:${from.toISOString()}:${to.toISOString()}`;
    if (!fresh) {
        const cached = readCachedBusy(key);
        if (cached) return cached;
    }
    try {
        const accessToken = await getAccessToken(connection);
        const busy = (await getProvider(connection.provider).listBusy(accessToken, from, to))
            .map((item) => ({ startAt: new Date(item.start), endAt: new Date(item.end) }))
            .filter((item) => Number.isFinite(item.startAt.getTime()) && item.endAt > item.startAt);
        writeCachedBusy(key, busy);
        await markHealthy(connection);
        return busy;
    } catch (error) {
        log.warn('Calendar busy lookup failed', { provider: connection.provider, error: describeError(error) });
        await markError(connection, connectionErrorMessage(error));
        return [];
    }
}

// Returns [{ startAt, endAt }] busy intervals from every calendar the host enabled for conflict checks.
async function getBusyIntervals(userId, from, to, { fresh = false } = {}) {
    const connections = await loadConnections({ userId: String(userId), checkConflicts: true });
    if (!connections.length) return [];
    const results = await Promise.all(connections.map((connection) => busyForConnection(connection, from, to, fresh)));
    return results.flat();
}

async function deleteEvents(connectionsById, events) {
    for (const event of events) {
        const connection = connectionsById.get(String(event.connectionId));
        if (!connection || !isProviderAvailable(connection.provider)) continue;
        try {
            const accessToken = await getAccessToken(connection);
            await getProvider(connection.provider).deleteEvent(accessToken, event.eventId);
        } catch (error) {
            if (isMissingEvent(error)) continue;
            log.warn('Calendar event delete failed', { provider: connection.provider, error: describeError(error) });
            await markError(connection, connectionErrorMessage(error));
        }
    }
}

// details: { title, description, location }
async function addBookingToCalendars(booking, details) {
    const connections = await loadConnections({ userId: String(booking.userId), addBookings: true });
    const created = [];
    for (const connection of connections) {
        if (!isProviderAvailable(connection.provider)) continue;
        try {
            const accessToken = await getAccessToken(connection);
            const eventId = await getProvider(connection.provider).createEvent(accessToken, {
                ...details,
                startAt: new Date(booking.startAt),
                endAt: new Date(booking.endAt),
            });
            if (eventId) created.push({ provider: connection.provider, connectionId: connection._id, eventId });
            await markHealthy(connection);
        } catch (error) {
            log.warn('Calendar event create failed', { provider: connection.provider, error: describeError(error) });
            await markError(connection, connectionErrorMessage(error));
        }
    }
    if (!created.length) return created;
    const saved = await Booking.findOneAndUpdate(
        { _id: booking._id, status: 'confirmed' },
        { $push: { externalEvents: { $each: created } } }
    );
    // The guest or host canceled while the events were being created: remove them again.
    if (!saved) {
        await deleteEvents(new Map(connections.map((connection) => [String(connection._id), connection])), created);
        return [];
    }
    return created;
}

async function removeBookingFromCalendars(booking) {
    const events = booking?.externalEvents || [];
    if (!events.length) return;
    const connections = await loadConnections({
        _id: { $in: events.map((event) => event.connectionId) },
        userId: String(booking.userId),
    });
    await deleteEvents(new Map(connections.map((connection) => [String(connection._id), connection])), events);
    await Booking.updateOne({ _id: booking._id }, { $set: { externalEvents: [] } });
}

function publicConnection(provider, connection) {
    return {
        provider,
        label: PROVIDERS[provider].label,
        available: isProviderAvailable(provider),
        connected: !!connection,
        accountEmail: connection?.accountEmail || '',
        checkConflicts: connection ? connection.checkConflicts : true,
        addBookings: connection ? connection.addBookings : true,
        status: connection?.status || null,
        lastError: connection?.lastError || '',
        lastSyncedAt: connection?.lastSyncedAt || null,
    };
}

async function listConnections(userId) {
    const connections = await CalendarConnection.find({ userId: String(userId) }).lean();
    const byProvider = new Map(connections.map((connection) => [connection.provider, connection]));
    return Object.keys(PROVIDERS).map((provider) => publicConnection(provider, byProvider.get(provider)));
}

async function updateSettings(userId, provider, settings) {
    const update = {};
    for (const field of ['checkConflicts', 'addBookings']) {
        if (typeof settings[field] === 'boolean') update[field] = settings[field];
    }
    const connection = await CalendarConnection.findOneAndUpdate(
        { userId: String(userId), provider },
        { $set: update },
        { returnDocument: 'after' }
    ).lean();
    return connection ? publicConnection(provider, connection) : null;
}

// Best effort: the stored tokens are deleted even when the provider cannot be reached.
async function revokeAccess(connection) {
    const definition = getProvider(connection.provider);
    if (!definition?.revoke) return;
    try {
        await definition.revoke(decrypt(connection.refreshToken));
    } catch (error) {
        log.warn('Calendar token revoke failed', { provider: connection.provider, error: describeError(error) });
    }
}

async function disconnect(userId, provider) {
    const connection = await CalendarConnection.findOne({ userId: String(userId), provider }).select('+refreshToken');
    if (!connection) return false;
    await revokeAccess(connection);
    await CalendarConnection.deleteOne({ _id: connection._id });
    return true;
}

// Account deletion: revoke and remove every calendar connection of the given users.
async function removeUserConnections(userIds) {
    const ids = userIds.map(String);
    const connections = await loadConnections({ userId: { $in: ids } });
    await Promise.all(connections.map(revokeAccess));
    const result = await CalendarConnection.deleteMany({ userId: { $in: ids } });
    return result?.deletedCount || 0;
}

module.exports = {
    PROVIDERS,
    getProvider,
    isProviderAvailable,
    redirectUri,
    createAuthorization,
    verifyState,
    completeAuthorization,
    getBusyIntervals,
    addBookingToCalendars,
    removeBookingFromCalendars,
    listConnections,
    updateSettings,
    disconnect,
    removeUserConnections,
    describeError,
    // Test hooks
    _setHttpClient(client) {
        http = client;
    },
    _clearBusyCache() {
        busyCache.clear();
    },
};
