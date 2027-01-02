'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const HtmlInjector = require('../backend/middleware/htmlInjector');

test('injectHtml replaces and escapes deployment legal metadata', () => {
    const injector = Object.create(HtmlInjector.prototype);
    injector.config = {
        App: {
            Name: 'Example <Cloud>',
        },
        LEGAL: {
            policyVersion: '2026-09-18',
            operatorName: 'Example & Partners',
            contactEmail: 'privacy@example.com',
            forumUrl: 'https://forum.example.com/?topic=terms&view=all',
            governingLaw: 'the laws of Example',
        },
        ANALYTICS: {
            scriptUrl: 'https://stats.example.com/script.js',
        },
    };
    injector.injectData = injector.getInjectData();
    injector.cache = {
        legal: '{{APP_NAME}}|{{LEGAL_OPERATOR_NAME}}|{{LEGAL_FORUM_URL}}|{{ANALYTICS_ORIGIN}}|{{LEGAL_POLICY_VERSION}}',
    };
    let body;

    injector.injectHtml('legal', {
        headersSent: false,
        send(value) {
            body = value;
        },
    });

    assert.equal(
        body,
        'Example &lt;Cloud&gt;|Example &amp; Partners|https://forum.example.com/?topic=terms&amp;view=all|https://stats.example.com|2026-09-18'
    );
});

test('injectHtml replaces APP_VERSION with package version unless disabled', () => {
    const { version } = require('../package.json');
    const render = (config) => {
        const injector = Object.create(HtmlInjector.prototype);
        injector.config = config;
        injector.injectData = injector.getInjectData();
        injector.cache = { home: '<span>{{APP_VERSION}}</span>' };
        let body;
        injector.injectHtml('home', {
            headersSent: false,
            send(value) {
                body = value;
            },
        });
        return body;
    };

    assert.equal(render({}), `<span>v${version}</span>`);
    assert.equal(render({ App: { ShowVersion: true } }), `<span>v${version}</span>`);
    assert.equal(render({ App: { ShowVersion: false } }), '<span></span>');
});

test('home page Santa hat follows HTML.santaHat (on unless SHOW_SANTA_HAT=false)', () => {
    const fs = require('node:fs');
    const path = require('node:path');
    const home = fs.readFileSync(path.join(__dirname, '../frontend/html/home.html'), 'utf8');
    for (const [config, enabled] of [
        [null, true],
        [{ HTML: {} }, true],
        [{ HTML: { santaHat: true } }, true],
        [{ HTML: { santaHat: false } }, false],
    ]) {
        const injector = Object.create(HtmlInjector.prototype);
        injector.config = config;
        const html = injector.replaceSantaHatSection(home);
        assert.equal(html.includes('id="santaHat"'), enabled);
        assert.equal(html.includes('js/santa-hat.js'), enabled);
        assert.equal(html.includes('SANTA_HAT_START'), false);
        assert.ok(html.includes('id="brandLogo"'));
        assert.ok(html.includes('js/home.js'));
    }
});

test('signup CTAs only promise a free start when SaaS billing is disabled', () => {
    const render = (config) => {
        const injector = Object.create(HtmlInjector.prototype);
        injector.config = config;
        injector.injectData = injector.getInjectData();
        injector.cache = { home: '{{APP_SIGNUP_CTA}}|{{APP_PLAN_NOTE}}|{{APP_SIGNUP_PLAN_NOTE}}' };
        let body;
        injector.injectHtml('home', {
            headersSent: false,
            send(value) {
                body = value;
            },
        });
        return body;
    };

    assert.equal(
        render({ SAAS: { enabled: true } }),
        'Get started|Paid plans, cancel anytime.|Creating an account is free. A paid plan is required to use your workspace.'
    );
    assert.equal(render({ SAAS: { enabled: false } }), 'Start free|Free to start.|');
    assert.equal(render({}), 'Start free|Free to start.|');
});

test('home features only promise email reminders when they are enabled', () => {
    const emailFeature = (config) => {
        const injector = Object.create(HtmlInjector.prototype);
        injector.config = config;
        return injector.getInjectData().APP_FEATURE_EMAIL;
    };

    assert.equal(emailFeature({ EMAIL_INVITATION: { reminders: true } }), 'Automatic email reminders');
    assert.equal(emailFeature({ EMAIL_INVITATION: { reminders: false } }), 'Invite with a single link');
    assert.equal(emailFeature({}), 'Invite with a single link');
});

test('cached pages survive a missing file and reload every time the file is replaced', async (t) => {
    const fs = require('node:fs');
    const os = require('node:os');
    const path = require('node:path');
    const { setTimeout: sleep } = require('node:timers/promises');

    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'html-injector-'));
    const page = path.join(directory, 'privacy.html');
    fs.writeFileSync(page, 'v1');

    const injector = new HtmlInjector([page], null);
    t.after(() => {
        injector.watchers.forEach((watcher) => watcher.close());
        fs.rmSync(directory, { recursive: true, force: true });
    });
    const errors = t.mock.method(console, 'error', () => {});
    const waitForCache = async (expected) => {
        for (let i = 0; i < 60 && injector.cache[page] !== expected; i++) await sleep(50);
        assert.equal(injector.cache[page], expected);
    };
    await sleep(100);

    fs.unlinkSync(page);
    await sleep(300);
    assert.equal(injector.cache[page], 'v1');

    fs.writeFileSync(page, 'v2');
    await waitForCache('v2');

    const replacement = path.join(directory, 'privacy.html.tmp');
    fs.writeFileSync(replacement, 'v3');
    fs.renameSync(replacement, page);
    await waitForCache('v3');

    fs.writeFileSync(page, 'v4');
    await waitForCache('v4');
    assert.equal(errors.mock.callCount(), 0);
});

test('the footer copyright follows the current year without a restart', (context) => {
    const fs = require('node:fs');
    const path = require('node:path');
    const { loadI18n } = require('./helpers/i18n');
    const home = fs.readFileSync(path.join(__dirname, '../frontend/html/home.html'), 'utf8');
    const injector = Object.create(HtmlInjector.prototype);
    injector.config = {};
    injector.injectData = injector.getInjectData();
    injector.cache = { home };

    context.mock.timers.enable({ apis: ['Date'], now: new Date(2042, 5, 1) });
    let body;
    injector.injectHtml('home', { headersSent: false, send: (value) => (body = value) });

    const [, key, year, text] = body.match(/<p data-i18n="([^"]+)" data-i18n-year="(\d+)">\s*(&copy; [^<]+?)\s*</);
    assert.equal(year, '2042');
    assert.equal(text, '&copy; 2042 MiroTalk, all rights reserved');
    for (const language of ['en', 'ar', 'ja']) {
        const { t } = loadI18n({ languages: [language] }).context;
        assert.match(t(key, { year }), /^© 2042 MiroTalk/);
    }
});
