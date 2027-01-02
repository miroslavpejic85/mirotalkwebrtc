'use strict';

const dns = require('dns');
const http = require('http');
const https = require('https');
const net = require('net');

// POST to an address chosen by a user. Users must not be able to reach the private network of the server
// (database, admin panels, cloud metadata), so only public IP addresses are allowed and redirects are not followed.

const TIMEOUT_MS = 10000;

const MESSAGES = {
    private: 'This address is not on the public internet',
    timeout: 'The server did not answer in time',
    unreachable: 'The server could not be reached',
};

const blockedIPv4 = new net.BlockList();
for (const [address, prefix] of [
    ['0.0.0.0', 8],
    ['10.0.0.0', 8],
    ['100.64.0.0', 10],
    ['127.0.0.0', 8],
    ['169.254.0.0', 16],
    ['172.16.0.0', 12],
    ['192.0.0.0', 24],
    ['192.0.2.0', 24],
    ['192.88.99.0', 24],
    ['192.168.0.0', 16],
    ['198.18.0.0', 15],
    ['198.51.100.0', 24],
    ['203.0.113.0', 24],
    ['224.0.0.0', 4],
    ['240.0.0.0', 4],
]) {
    blockedIPv4.addSubnet(address, prefix, 'ipv4');
}

// Only global unicast is public; the exceptions inside it can carry an IPv4 address or are not routed.
const globalIPv6 = new net.BlockList();
globalIPv6.addSubnet('2000::', 3, 'ipv6');
const blockedIPv6 = new net.BlockList();
for (const [address, prefix] of [
    ['2001::', 23],
    ['2001:db8::', 32],
    ['2002::', 16],
    ['3fff::', 20],
]) {
    blockedIPv6.addSubnet(address, prefix, 'ipv6');
}

function isPublicAddress(address) {
    const family = net.isIP(address);
    if (family === 4) return !blockedIPv4.check(address, 'ipv4');
    if (family === 6) return globalIPv6.check(address, 'ipv6') && !blockedIPv6.check(address, 'ipv6');
    return false;
}

// For installs that send webhooks to an app on the same network, such as n8n.
function isPrivateNetworkAllowed() {
    return process.env.WEBHOOK_ALLOW_PRIVATE_NETWORK === 'true';
}

function requestError(message) {
    return Object.assign(new Error(message), { isWebhookError: true });
}

// The check runs on the address the connection uses, so a name cannot point elsewhere after being checked.
function publicLookup(hostname, options, callback) {
    dns.lookup(hostname, options, (error, address, family) => {
        if (error) return callback(error);
        const addresses = Array.isArray(address) ? address.map((item) => item.address) : [address];
        if (!addresses.every(isPublicAddress)) return callback(requestError(MESSAGES.private));
        return callback(null, address, family);
    });
}

// Resolves with the HTTP status; rejects with a message that can be shown to the user.
function postJson(url, body, headers, { timeoutMs = TIMEOUT_MS } = {}) {
    return new Promise((resolve, reject) => {
        const target = new URL(url);
        const allowPrivate = isPrivateNetworkAllowed();
        const hostname = target.hostname.replace(/^\[|\]$/g, '');
        // The lookup is skipped for plain IP addresses.
        if (!allowPrivate && net.isIP(hostname) && !isPublicAddress(hostname)) {
            return reject(requestError(MESSAGES.private));
        }
        const { request } = target.protocol === 'https:' ? https : http;
        const req = request(
            target,
            {
                method: 'POST',
                agent: false,
                signal: AbortSignal.timeout(timeoutMs),
                headers: {
                    ...headers,
                    'Content-Type': 'application/json',
                    'Content-Length': Buffer.byteLength(body),
                    'User-Agent': 'MiroTalk-Webhooks/1.0',
                },
                ...(allowPrivate ? {} : { lookup: publicLookup }),
            },
            (res) => {
                resolve(res.statusCode);
                res.destroy(); // the answer is not read
            }
        );
        req.on('error', (error) => {
            if (error.isWebhookError) return reject(error);
            const timedOut = error.name === 'AbortError' || error.name === 'TimeoutError' || error.code === 'ETIMEDOUT';
            reject(requestError(timedOut ? MESSAGES.timeout : MESSAGES.unreachable));
        });
        req.end(body);
    });
}

module.exports = { isPrivateNetworkAllowed, isPublicAddress, postJson };
