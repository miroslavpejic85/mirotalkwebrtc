'use strict';

// Proxies on the same host or private network (nginx, Docker, ...) are trusted by default. A client that connects
// directly from a public address is not, so its X-Forwarded-For header is ignored.
const DEFAULT_TRUST_PROXY = 'loopback, linklocal, uniquelocal';

// TRUST_PROXY: number of proxies in front of the app, a comma-separated list of proxy addresses/subnets, or false.
function trustProxy(value = process.env.TRUST_PROXY) {
    const setting = String(value ?? '').trim();
    if (!setting) return DEFAULT_TRUST_PROXY;
    if (setting === 'false') return false;
    // Trusting every hop would let clients forge their address again.
    if (setting === 'true') return 1;
    return /^\d+$/.test(setting) ? Number(setting) : setting;
}

module.exports = trustProxy;
