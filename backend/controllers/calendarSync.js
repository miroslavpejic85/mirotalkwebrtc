'use strict';

const User = require('../models/users');
const calendarSync = require('../lib/calendarSync');
const logs = require('../common/logs');

const log = new logs('Controllers-calendarSync');

const STATE_COOKIE = 'mirotalk_calendar_oauth';
const STATE_COOKIE_PATH = '/api/v1/booking/calendars';

function stateCookieOptions(maxAge) {
    return {
        httpOnly: true,
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production',
        path: STATE_COOKIE_PATH,
        ...(maxAge ? { maxAge } : {}),
    };
}

async function authUser(req) {
    if (!req.user) return null;
    return User.findOne({ email: req.user.email, username: req.user.username }).select('_id').lean();
}

function knownProvider(req, res) {
    if (calendarSync.getProvider(req.params.provider)) return req.params.provider;
    res.status(404).json({ message: 'Unknown calendar provider' });
    return null;
}

function resultRedirect(res, provider, outcome, reason) {
    const params = new URLSearchParams({ calendar: outcome, provider });
    if (reason) params.set('reason', reason);
    res.clearCookie(STATE_COOKIE, stateCookieOptions());
    return res.redirect(`/client?${params}`);
}

async function listCalendars(req, res) {
    try {
        const user = await authUser(req);
        if (!user) return res.status(403).json({ message: 'Access denied' });
        return res.status(200).json(await calendarSync.listConnections(user._id));
    } catch (error) {
        log.error('List calendar connections error', error);
        return res.status(400).json({ message: 'Unable to load calendar connections' });
    }
}

async function connectCalendar(req, res) {
    const provider = knownProvider(req, res);
    if (!provider) return;
    try {
        const user = await authUser(req);
        if (!user) return res.status(403).json({ message: 'Access denied' });
        if (!calendarSync.isProviderAvailable(provider)) {
            return res.status(400).json({ message: 'This calendar provider is not configured on the server' });
        }
        const { url, nonce, maxAge } = calendarSync.createAuthorization(provider, user._id);
        res.cookie(STATE_COOKIE, nonce, stateCookieOptions(maxAge));
        return res.status(200).json({ url });
    } catch (error) {
        log.error('Start calendar connection error', error);
        return res.status(400).json({ message: 'Unable to start calendar connection' });
    }
}

async function calendarCallback(req, res) {
    const provider = calendarSync.getProvider(req.params.provider) ? req.params.provider : null;
    if (!provider) return res.status(404).json({ message: 'Unknown calendar provider' });
    if (req.query.error) return resultRedirect(res, provider, 'error', 'denied');

    const userId = calendarSync.verifyState(req.query.state, provider, req.cookies?.[STATE_COOKIE]);
    if (!userId || !req.query.code) return resultRedirect(res, provider, 'error', 'expired');
    try {
        const user = await User.findById(userId).select('_id').lean();
        if (!user) return resultRedirect(res, provider, 'error', 'expired');
        await calendarSync.completeAuthorization(provider, req.query.code, user._id);
        return resultRedirect(res, provider, 'connected');
    } catch (error) {
        log.error('Complete calendar connection error', { provider, error: calendarSync.describeError(error) });
        return resultRedirect(res, provider, 'error', 'failed');
    }
}

async function updateCalendar(req, res) {
    const provider = knownProvider(req, res);
    if (!provider) return;
    try {
        const user = await authUser(req);
        if (!user) return res.status(403).json({ message: 'Access denied' });
        const body = req.body || {};
        for (const field of ['checkConflicts', 'addBookings']) {
            if (body[field] !== undefined && typeof body[field] !== 'boolean') {
                return res.status(400).json({ message: `Invalid ${field}` });
            }
        }
        const connection = await calendarSync.updateSettings(user._id, provider, body);
        if (!connection) return res.status(404).json({ message: 'Calendar is not connected' });
        return res.status(200).json(connection);
    } catch (error) {
        log.error('Update calendar connection error', error);
        return res.status(400).json({ message: 'Unable to update calendar settings' });
    }
}

async function disconnectCalendar(req, res) {
    const provider = knownProvider(req, res);
    if (!provider) return;
    try {
        const user = await authUser(req);
        if (!user) return res.status(403).json({ message: 'Access denied' });
        if (!(await calendarSync.disconnect(user._id, provider))) {
            return res.status(404).json({ message: 'Calendar is not connected' });
        }
        return res.status(200).json({ message: 'Calendar disconnected' });
    } catch (error) {
        log.error('Disconnect calendar error', error);
        return res.status(400).json({ message: 'Unable to disconnect calendar' });
    }
}

module.exports = {
    STATE_COOKIE,
    listCalendars,
    connectCalendar,
    calendarCallback,
    updateCalendar,
    disconnectCalendar,
};
