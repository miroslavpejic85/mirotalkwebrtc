'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { securityHeaders, buildCsp, getAssetUrls } = require('../backend/middleware/securityHeaders');

const frontend = path.join(__dirname, '../frontend');
const readAll = (folder, extension) =>
    fs
        .readdirSync(path.join(frontend, folder))
        .filter((file) => file.endsWith(extension))
        .map((file) => fs.readFileSync(path.join(frontend, folder, file), 'utf8'));

function getHeaders(t, env = {}, { getPages = () => [], analyticsUrl } = {}) {
    for (const name of ['SERVER_URL', 'CONTENT_SECURITY_POLICY', 'HSTS_MAX_AGE']) {
        const previous = process.env[name];
        t.after(() => (previous === undefined ? delete process.env[name] : (process.env[name] = previous)));
        if (env[name] === undefined) delete process.env[name];
        else process.env[name] = env[name];
    }
    const middleware = securityHeaders(getPages, analyticsUrl);
    return () => {
        const headers = {};
        const res = { setHeader: (name, value) => (headers[name] = value), removeHeader() {} };
        middleware({}, res, () => {});
        return headers;
    };
}

const getDirective = (csp, name) =>
    csp
        .split('; ')
        .find((directive) => directive.startsWith(`${name} `))
        .split(' ')
        .slice(1);

test('scripts are limited to the files the pages load, and inline code is blocked', () => {
    const html = `<script defer
        src="https://cdn.example.com/lib@1.0.0/lib.min.js" integrity="sha384-x"></script>
        <script src="../js/app.js"></script>
        <link rel="preconnect" href="https://fonts.example.com" />
        <link href="https://fonts.example.com/css2?family=A;B&display=swap" rel="stylesheet" />`;
    const csp = buildCsp(getAssetUrls(html), 'https://stats.example.com/script.js');

    assert.deepEqual(getDirective(csp, 'script-src'), [
        "'self'",
        'https://cdn.example.com/lib@1.0.0/lib.min.js',
        'https://stats.example.com',
    ]);
    assert.deepEqual(getDirective(csp, 'script-src-attr'), ["'none'"]);
    assert.ok(getDirective(csp, 'style-src').includes('https://fonts.example.com/css2'));
    assert.ok(!csp.includes('undefined') && !csp.includes('null'));
});

test('an analytics script on this server or a bad URL adds nothing to the policy', () => {
    for (const url of ['/script.js', '', undefined, 'javascript:alert(1)']) {
        assert.deepEqual(getDirective(buildCsp(getAssetUrls(''), url), 'script-src'), ["'self'"]);
    }
});

test('the policy follows pages that change while the server runs', (t) => {
    let pages = ['<script src="https://cdn.example.com/a@1.js"></script>'];
    const send = getHeaders(t, {}, { getPages: () => pages });
    assert.match(send()['Content-Security-Policy'], /a@1\.js/);
    pages = ['<script src="https://cdn.example.com/a@2.js"></script>'];
    assert.match(send()['Content-Security-Policy'], /a@2\.js/);
    assert.doesNotMatch(send()['Content-Security-Policy'], /a@1\.js/);
});

test('CONTENT_SECURITY_POLICY can only report or be turned off', (t) => {
    const report = getHeaders(t, { CONTENT_SECURITY_POLICY: 'report' })();
    assert.ok(report['Content-Security-Policy-Report-Only']);
    assert.equal(report['Content-Security-Policy'], undefined);

    const off = getHeaders(t, { CONTENT_SECURITY_POLICY: 'false' })();
    assert.ok(!Object.keys(off).some((name) => name.startsWith('Content-Security-Policy')));
    assert.equal(off['X-Content-Type-Options'], 'nosniff');
});

test('HSTS is sent only for HTTPS deployments, without subdomains, and can be undone', (t) => {
    const hsts = (env) => getHeaders(t, env)()['Strict-Transport-Security'];
    assert.equal(hsts({ SERVER_URL: 'http://192.168.1.10:9000' }), undefined);
    assert.equal(hsts({ SERVER_URL: 'https://meet.example.com' }), 'max-age=15552000');
    assert.equal(hsts({ SERVER_URL: 'https://meet.example.com', HSTS_MAX_AGE: '0' }), 'max-age=0');
});

test('pages have no inline scripts or event attributes, which the policy would block', () => {
    for (const source of [...readAll('html', '.html'), ...readAll('js', '.js')]) {
        assert.doesNotMatch(source, /<[a-z][^<>]*\son[a-z]+="/i);
    }
    for (const html of readAll('html', '.html')) {
        for (const [tag] of html.matchAll(/<script\b[^>]*>/g)) assert.match(tag, /\ssrc="/);
    }
});

test('every row button names an action that exists', () => {
    const source = fs.readFileSync(path.join(frontend, 'js/client.js'), 'utf8');
    const actions = source.match(/^const rowActions = \{([\s\S]*?)^\};/m)[1];
    const used = new Set([...source.matchAll(/data-row-action="(\w+)"/g)].map(([, name]) => name));
    assert.ok(used.size > 15);
    for (const name of used) assert.match(actions, new RegExp(`^\\s+${name}[,:]`, 'm'));
});
