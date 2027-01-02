'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');

test('the API docs page works with local files only and describes the API', async (t) => {
    const app = express();
    app.use('/api/v1', require('../backend/routes/api'));
    const server = await new Promise((resolve) => {
        const instance = app.listen(0, '127.0.0.1', () => resolve(instance));
    });
    t.after(() => server.close());
    const docs = `http://127.0.0.1:${server.address().port}/api/v1/docs`;

    const page = await fetch(docs);
    assert.equal(page.url, `${docs}/`, 'relative files need the trailing slash');
    const scripts = [...(await page.text()).matchAll(/<script\b[^>]*>/g)].map(
        ([tag]) => tag.match(/src="([^"]+)"/)?.[1]
    );
    assert.ok(scripts.length > 0);
    for (const src of scripts) {
        // The Content-Security-Policy blocks inline scripts and other hosts.
        assert.match(src, /^\.\//);
        assert.equal((await fetch(new URL(src, page.url), { method: 'HEAD' })).status, 200);
    }

    const { openapi, paths } = await (await fetch(`${docs}/openapi.json`)).json();
    assert.match(openapi, /^3\./);
    assert.ok(paths['/user/login'].post);
});
