'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.resolve(__dirname, '../frontend/js/stats.js'), 'utf8');

async function loadStats(analytics) {
    const appended = [];
    const context = {
        window: { location: { origin: 'https://app.example.com' } },
        URL,
        console: { warn() {} },
        fetch: async () => ({ ok: true, json: async () => ({ analytics }) }),
        document: {
            createElement: () => ({ dataset: {} }),
            head: { appendChild: (script) => appended.push(script) },
        },
    };
    vm.createContext(context);
    vm.runInContext(source, context);
    await new Promise((resolve) => setImmediate(resolve));
    return { context, script: appended[0] };
}

test('funnel events wait for Umami and are sent in order once it loads', async () => {
    const { context, script } = await loadStats({
        enabled: true,
        scriptUrl: 'https://stats.example.com/script.js',
        websiteId: 'site',
    });
    const sent = [];

    context.trackEvent('signup-submitted', { plan: 'yearly' });
    context.trackEvent('signup-completed', { plan: 'yearly' });
    assert.deepEqual(sent, []);

    context.window.umami = { track: (name, data) => sent.push([name, data]) };
    script.onload();
    context.trackEvent('checkout-started', { plan: 'yearly' });

    assert.deepEqual(
        sent.map(([name]) => name),
        ['signup-submitted', 'signup-completed', 'checkout-started']
    );
});

test('funnel events are dropped when analytics is disabled', async () => {
    const { context, script } = await loadStats({ enabled: false });
    context.window.umami = { track: () => assert.fail('disabled analytics must not track') };

    context.trackEvent('signup-submitted', { plan: 'none' });

    assert.equal(script, undefined);
});
