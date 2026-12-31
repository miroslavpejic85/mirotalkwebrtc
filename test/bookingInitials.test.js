'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { i18nGlobals } = require('./helpers/i18n');

const BOOKING_SCRIPT = path.resolve(__dirname, '../frontend/js/booking.js');

function loadBooking() {
    const elements = new Map();
    const makeElement = () => ({
        addEventListener() {},
        replaceChildren() {
            this.textContent = '';
        },
    });
    const document = {
        getElementById(id) {
            if (!elements.has(id)) elements.set(id, makeElement());
            return elements.get(id);
        },
        querySelector: () => makeElement(),
    };
    const context = {
        ...i18nGlobals(),
        window: {
            location: { pathname: '/book/cancel/token' },
            matchMedia: () => ({ addEventListener() {} }),
        },
        document,
        getComputedStyle: () => ({ getPropertyValue: () => '' }),
        axios: {
            get: async () => {
                throw new Error('unused');
            },
        },
    };
    vm.runInNewContext(fs.readFileSync(BOOKING_SCRIPT, 'utf8'), context);
    return context;
}

test('booking host initials preserve non-BMP first characters', () => {
    const booking = loadBooking();

    assert.equal(booking.hostInitials('𠮷田 太郎'), '𠮷太');
    assert.equal(booking.hostInitials('😀 Smith'), '😀S');
    assert.equal(booking.hostInitials('Ada Lovelace'), 'AL');
    assert.equal(booking.hostInitials('Ada   Lovelace'), 'AL');
    assert.equal(booking.hostInitials('Ada'), 'A');
    assert.equal(booking.hostInitials(''), '');

    const avatar = {
        textContent: '',
        replaceChildren() {
            this.textContent = '';
        },
    };
    booking.setHostAvatar(avatar, '𠮷田 太郎');
    assert.equal(avatar.textContent, '𠮷太');
});
