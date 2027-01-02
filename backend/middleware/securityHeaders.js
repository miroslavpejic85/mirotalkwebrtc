'use strict';

const helmet = require('helmet');

const DEFAULT_HSTS_MAX_AGE = 180 * 24 * 60 * 60; // seconds

// Exact URLs of the scripts and stylesheets a page loads from CDNs, so updating a version in the HTML is enough.
function getAssetUrls(html) {
    const collect = (pattern) =>
        [...html.matchAll(pattern)]
            .map(([tag]) => tag.match(/\s(?:src|href)="(https?:\/\/[^"?#]+)/)?.[1])
            .filter(Boolean);
    return {
        scripts: collect(/<script\b[^>]*>/g),
        styles: collect(/<link\b[^>]*\brel="stylesheet"[^>]*>/g),
    };
}

function getOrigin(value) {
    try {
        const { protocol, origin } = new URL(value);
        return ['http:', 'https:'].includes(protocol) ? origin : null;
    } catch {
        return null; // empty, or a path on this server
    }
}

// Inline scripts and onclick-style attributes are blocked, so injected HTML cannot run code.
function buildCsp({ scripts, styles }, analyticsUrl) {
    const analytics = getOrigin(analyticsUrl);
    const directives = {
        'default-src': ["'self'"],
        'script-src': ["'self'", ...scripts, analytics],
        'script-src-attr': ["'none'"],
        // Style attributes are used by the pages and by SweetAlert2, Tippy.js and flatpickr.
        'style-src': ["'self'", "'unsafe-inline'", ...styles],
        'font-src': ["'self'", 'https:', 'data:'],
        // Logos, host photos, service links and analytics are chosen by each deployment or its users.
        'img-src': ["'self'", 'https:', 'http:', 'data:', 'blob:'],
        'connect-src': ["'self'", 'https:', analytics],
        'frame-src': ["'self'", 'https:', 'http:'],
        'media-src': ["'self'", 'https:'],
        'object-src': ["'none'"],
        'base-uri': ["'self'"],
        'form-action': ["'self'"],
    };
    return Object.entries(directives)
        .map(([name, sources]) => [name, ...new Set(sources.filter(Boolean))].join(' '))
        .join('; ');
}

function getCspHeader(mode = process.env.CONTENT_SECURITY_POLICY) {
    const value = String(mode ?? '')
        .trim()
        .toLowerCase();
    if (value === 'false') return null;
    return value === 'report' ? 'Content-Security-Policy-Report-Only' : 'Content-Security-Policy';
}

// Only when SERVER_URL is HTTPS: browsers remember it and then refuse plain HTTP for this host.
function getHsts() {
    if (!/^https:/i.test(process.env.SERVER_URL || '')) return false;
    const setting = String(process.env.HSTS_MAX_AGE ?? '').trim();
    return { maxAge: /^\d+$/.test(setting) ? Number(setting) : DEFAULT_HSTS_MAX_AGE, includeSubDomains: false };
}

/**
 * Security headers of every response. Framing is handled by embedHeaders (ALLOWED_EMBED_ORIGINS).
 * @param {() => string[]} getPages current HTML of the pages
 * @param {string} analyticsUrl
 */
function securityHeaders(getPages, analyticsUrl) {
    const cspHeader = getCspHeader();
    let pagesKey;
    let csp;

    const setHeaders = helmet({
        contentSecurityPolicy: false,
        xFrameOptions: false,
        // These would break logos and images used on other sites, and sign-in popups.
        crossOriginResourcePolicy: false,
        crossOriginOpenerPolicy: false,
        originAgentCluster: false,
        xDnsPrefetchControl: false,
        referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
        strictTransportSecurity: getHsts(),
    });

    return (req, res, next) => {
        if (cspHeader) {
            const pages = getPages();
            if (pages !== pagesKey) {
                pagesKey = pages;
                csp = buildCsp(getAssetUrls(pages.join('\n')), analyticsUrl);
            }
            res.setHeader(cspHeader, csp);
        }
        setHeaders(req, res, next);
    };
}

module.exports = { securityHeaders, buildCsp, getAssetUrls };
