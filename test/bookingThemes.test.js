'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const HtmlInjector = require('../backend/middleware/htmlInjector');
const { BOOKING_THEMES } = require('../backend/common/bookingThemes');

const read = (file) => fs.readFileSync(path.join(__dirname, '../frontend', file), 'utf8');
const styles = read('css/booking.css');

function tokens(selector) {
    const start = styles.indexOf(`${selector} {`);
    assert.notEqual(start, -1, `Missing ${selector}`);
    const block = styles.slice(start, styles.indexOf('}', start));
    return Object.fromEntries([...block.matchAll(/(--[a-z-]+): ([^;]+);/g)].map((match) => [match[1], match[2]]));
}

function luminance(hex) {
    const [r, g, b] = hex.match(/[a-f\d]{2}/gi).map((channel) => {
        const value = parseInt(channel, 16) / 255;
        return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    });
    return r * 0.2126 + g * 0.7152 + b * 0.0722;
}

function contrast(a, b) {
    const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (light + 0.05) / (dark + 0.05);
}

test('every booking theme keeps text readable (WCAG AA)', () => {
    const light = tokens(':root');
    const pairs = [
        ['--ink', ['--canvas', '--paper', '--panel', '--accent-soft']],
        ['--muted', ['--canvas', '--paper', '--panel']],
        ['--accent', ['--canvas', '--paper', '--panel', '--accent-soft']],
        ['--danger', ['--paper', '--danger-soft']],
        ['--on-accent', ['--accent', '--accent-hover']],
        ['--on-danger', ['--danger']],
    ];
    for (const theme of BOOKING_THEMES) {
        const values = theme === 'light' ? light : { ...light, ...tokens(`html[data-theme='${theme}']`) };
        for (const [text, backgrounds] of pairs) {
            for (const background of backgrounds) {
                const ratio = contrast(values[text], values[background]);
                assert.ok(ratio >= 4.5, `${theme}: ${text} on ${background} is ${ratio.toFixed(2)}:1`);
            }
        }
    }
});

test('auto uses the dark theme values on dark devices', () => {
    assert.deepEqual(tokens("html[data-theme='auto']"), tokens("html[data-theme='dark']"));
});

test('the booking settings and the event form offer every theme', () => {
    for (const name of ['booking-theme', 'event-theme']) {
        const offered = [...read('html/client.html').matchAll(new RegExp(`name="${name}" value="([a-z]+)"`, 'g'))];
        assert.deepEqual(
            offered.map((match) => match[1]),
            BOOKING_THEMES
        );
    }
});

test('the page theme applies to one response only', () => {
    const injector = Object.create(HtmlInjector.prototype);
    injector.injectData = injector.getInjectData();
    injector.cache = { booking: read('html/booking.html'), event: read('html/event.html') };
    const render = (pageData, page = 'booking') => {
        let body;
        injector.injectHtml(page, { headersSent: false, send: (value) => (body = value) }, pageData);
        return body;
    };

    assert.match(render({ APP_BOOKING_THEME: 'dark' }), /<html lang="en" data-theme="dark">/);
    assert.match(render(), /<html lang="en" data-theme="light">/);
    assert.match(render({ APP_EVENT_THEME: 'ocean' }, 'event'), /<html lang="en" data-theme="ocean">/);
    assert.match(render(undefined, 'event'), /<html lang="en" data-theme="light">/);
});
