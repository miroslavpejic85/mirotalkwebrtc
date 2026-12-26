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

test('home features only promise calendar sync and reminders when they are configured', () => {
    const keys = [
        'CALENDAR_SYNC_GOOGLE_CLIENT_ID',
        'CALENDAR_SYNC_GOOGLE_CLIENT_SECRET',
        'CALENDAR_SYNC_MICROSOFT_CLIENT_ID',
        'CALENDAR_SYNC_MICROSOFT_CLIENT_SECRET',
        'CALENDAR_SYNC_ENCRYPTION_KEY',
    ];
    const saved = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
    const features = (config = {}) => {
        const injector = Object.create(HtmlInjector.prototype);
        injector.config = config;
        const { APP_FEATURE_CALENDAR, APP_FEATURE_EMAIL } = injector.getInjectData();
        return [APP_FEATURE_CALENDAR, APP_FEATURE_EMAIL];
    };

    try {
        keys.forEach((key) => delete process.env[key]);
        assert.deepEqual(features(), ['Calendar invites for every booking', 'Invite with a single link']);

        process.env.CALENDAR_SYNC_ENCRYPTION_KEY = 'test';
        process.env.CALENDAR_SYNC_GOOGLE_CLIENT_ID = 'id';
        process.env.CALENDAR_SYNC_GOOGLE_CLIENT_SECRET = 'secret';
        assert.equal(features()[0], 'Google calendar sync');

        process.env.CALENDAR_SYNC_MICROSOFT_CLIENT_ID = 'id';
        process.env.CALENDAR_SYNC_MICROSOFT_CLIENT_SECRET = 'secret';
        assert.deepEqual(features({ EMAIL_INVITATION: { reminders: true } }), [
            'Google &amp; Outlook calendar sync',
            'Automatic email reminders',
        ]);
    } finally {
        for (const key of keys) {
            if (saved[key] === undefined) delete process.env[key];
            else process.env[key] = saved[key];
        }
    }
});
