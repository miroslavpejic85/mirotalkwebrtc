'use strict';

const MASK = '***';
const MAX_DEPTH = 8;
const SENSITIVE_KEY = /passw|passphrase|token|secret|authorization|cookie|challenge|api_?key|backup_?codes/i;

const SECRET_PATTERNS = [
    // Credentials in connection strings: mongodb://user:password@host
    [/([a-z][a-z0-9+.-]{0,20}:\/\/)[^\s/@]*:[^\s/]*@/gi, `$1${MASK}@`],
    // ?token=... and similar query parameters
    [/([?&][^=?&\s]{0,40}(?:token|secret|password|challenge|code|state)=)[^&\s"']+/gi, `$1${MASK}`],
    // Tokens carried in the path
    [
        /(\/(?:password\/reset\/verify|token\/SFU|(?:booking|book)\/(?:cancel|reschedule)|events?\/registration)\/)[^/?\s"']+/gi,
        `$1${MASK}`,
    ],
    // JSON Web Tokens
    [/(?<![\w-])eyJ[\w-]+\.[\w-]+\.[\w-]+/g, MASK],
];

function redactString(text) {
    return SECRET_PATTERNS.reduce((result, [pattern, replacement]) => result.replace(pattern, replacement), text);
}

function redactError(error, depth, seen) {
    // Own properties can hold a whole HTTP request (axios) with its body and headers: keep only simple ones.
    const details = {};
    for (const [key, value] of Object.entries(error)) {
        if (['name', 'message', 'stack', 'toJSON'].includes(key) || value === null) continue;
        if (typeof value !== 'object' && typeof value !== 'function') {
            details[key] = redactValue(value, key, depth + 1, seen);
        }
    }
    const message = redactString(String(error.message));
    const copy = new Error(message);
    Object.defineProperty(copy, 'name', { value: error.name });
    copy.stack = redactString(String(error.stack || message));
    // JSON logs would otherwise drop the message and stack, which are not enumerable.
    Object.defineProperty(copy, 'toJSON', {
        value: () => ({ name: error.name, message, stack: copy.stack, ...details }),
    });
    return Object.assign(copy, details);
}

function redactValue(value, key, depth, seen) {
    if (typeof value === 'string') return SENSITIVE_KEY.test(key) && value ? MASK : redactString(value);
    if (value === null || typeof value !== 'object') return value;
    if (SENSITIVE_KEY.test(key)) return MASK;
    if (value instanceof Date || value instanceof RegExp || typeof value.toHexString === 'function') return value;
    if (Buffer.isBuffer(value)) return `<Buffer ${value.length} bytes>`;
    if (seen.has(value)) return '[Circular]';
    if (depth > MAX_DEPTH) return '[Object]';
    seen.add(value);
    let result;
    if (value instanceof Error) {
        result = redactError(value, depth, seen);
    } else if (Array.isArray(value)) {
        result = Array.from(value, (item) => redactValue(item, '', depth + 1, seen));
    } else {
        const source = typeof value.toObject === 'function' ? value.toObject() : value;
        const entries = source instanceof Map ? [...source] : Object.entries(source || {});
        result = Object.fromEntries(
            entries.map(([name, item]) => [name, redactValue(item, String(name), depth + 1, seen)])
        );
    }
    seen.delete(value);
    return result;
}

// Copy of any log payload with passwords, tokens and connection credentials masked.
function redact(value) {
    try {
        return redactValue(value, '', 0, new Set());
    } catch (error) {
        // Logging must never break the request, for example because of a throwing getter.
        return `[Unable to log: ${error.message}]`;
    }
}

module.exports = { redact, redactString };
