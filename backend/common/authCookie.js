'use strict';

const { hasExternalEmbedOrigins } = require('../middleware/embedHeaders');

const AUTH_COOKIE_NAME = 'mirotalk_auth';
// Session of a sign-in made inside an iframe of another site, where browsers do not send the SameSite=Lax cookie.
const EMBED_COOKIE_NAME = 'mirotalk_auth_embed';

// Other sites can make the browser send the embed cookie, so only requests of our own pages may change data with it.
function getEmbedToken(req) {
    const token = req?.cookies?.[EMBED_COOKIE_NAME];
    if (!token || !hasExternalEmbedOrigins) return undefined;
    const readOnly = ['GET', 'HEAD'].includes(req.method);
    return readOnly || req.headers?.['sec-fetch-site'] === 'same-origin' ? token : undefined;
}

// Never read from the query string: URLs end up in browser history and proxy access logs.
function getAuthToken(req) {
    return (
        req?.body?.token ||
        req?.headers['x-access-token'] ||
        req?.headers['authorization'] ||
        req?.headers['Authorization'] ||
        req?.cookies?.[AUTH_COOKIE_NAME] ||
        getEmbedToken(req)
    );
}

// Browsers drop Secure cookies on plain HTTP, which would make signing in impossible there.
function isHttps(res) {
    return res.req?.secure === true || /^https:/i.test(process.env.SERVER_URL || '');
}

function getCookieOptions(res) {
    return {
        httpOnly: true,
        sameSite: 'lax',
        secure: isHttps(res),
        path: '/',
    };
}

// Partitioned: the browser keeps one cookie per embedding site and never shares it with the others.
const EMBED_COOKIE_OPTIONS = { httpOnly: true, sameSite: 'none', secure: true, partitioned: true, path: '/' };

function setAuthCookie(res, token) {
    res.cookie(AUTH_COOKIE_NAME, token, getCookieOptions(res));
    // The header is sent by frontend/js/api.js when the page runs inside an iframe.
    if (hasExternalEmbedOrigins && isHttps(res) && res.req?.headers?.['x-embedded'] === '1') {
        res.cookie(EMBED_COOKIE_NAME, token, EMBED_COOKIE_OPTIONS);
    }
}

function clearAuthCookie(res) {
    res.clearCookie(AUTH_COOKIE_NAME, getCookieOptions(res));
    if (hasExternalEmbedOrigins && isHttps(res)) res.clearCookie(EMBED_COOKIE_NAME, EMBED_COOKIE_OPTIONS);
}

module.exports = {
    AUTH_COOKIE_NAME,
    getAuthToken,
    setAuthCookie,
    clearAuthCookie,
};
