'use strict';

const { hasExternalEmbedOrigins } = require('../middleware/embedHeaders');

const AUTH_COOKIE_NAME = 'mirotalk_auth';
// Session of a sign-in made inside an iframe of another site, where browsers do not send the SameSite=Lax cookie.
const EMBED_COOKIE_NAME = 'mirotalk_auth_embed';

const isReadOnly = (req) => ['GET', 'HEAD', 'OPTIONS'].includes(req.method);

// A request that changes data and was started by a page of another origin, for example another subdomain: the browser
// adds our cookies to it, so a session cookie does not prove that the user wanted it. Browsers send this header on HTTPS
// and localhost only; without it the SameSite attribute of the cookies still stops other sites.
function isForeignWrite(req) {
    const site = req?.headers?.['sec-fetch-site'];
    return !!site && !isReadOnly(req) && !['same-origin', 'none'].includes(site);
}

// Other sites can make the browser send the embed cookie (SameSite=None), so here the header is required.
function getEmbedToken(req) {
    const token = req?.cookies?.[EMBED_COOKIE_NAME];
    if (!token || !hasExternalEmbedOrigins) return undefined;
    return isReadOnly(req) || req.headers?.['sec-fetch-site'] === 'same-origin' ? token : undefined;
}

// API clients send the token in a header, the website in a cookie. Never read from the query string, as URLs end up in
// browser history and proxy access logs, nor from the body, which a form of another site can send.
function getAuthToken(req) {
    const headerToken =
        req?.headers['x-access-token'] || req?.headers['authorization'] || req?.headers['Authorization'];
    if (headerToken) return headerToken;
    if (isForeignWrite(req)) return undefined;
    return req?.cookies?.[AUTH_COOKIE_NAME] || getEmbedToken(req);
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
    isForeignWrite,
    setAuthCookie,
    clearAuthCookie,
};
