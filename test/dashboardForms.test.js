'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function load(file, names, context = {}) {
    const source = fs.readFileSync(path.join(__dirname, '../frontend/js', file), 'utf8');
    const functions = names.map((name) => {
        const match = source.match(new RegExp(`^function ${name}\\([\\s\\S]*?^}`, 'm'));
        assert.ok(match, `${name} not found in ${file}`);
        return match[0];
    });
    vm.runInNewContext(functions.join('\n'), context);
    return context;
}

function element(properties = {}) {
    const attributes = {};
    return {
        attributes,
        setAttribute: (name, value) => (attributes[name] = value),
        removeAttribute: (name) => delete attributes[name],
        ...properties,
    };
}

test('events list the next one first and the ended ones last, latest on top', () => {
    const { sortEvents } = load('events-manage.js', ['hasEventEnded', 'sortEvents']);
    const now = Date.parse('2026-06-15T12:00:00Z');
    const events = [
        ['old', '2026-01-01T10:00:00Z'],
        ['recent', '2026-06-14T10:00:00Z'],
        ['running', '2026-06-15T11:30:00Z'],
        ['later', '2026-07-01T10:00:00Z'],
        ['next', '2026-06-15T13:00:00Z'],
    ].map(([id, startAt]) => ({ id, startAt, duration: 60 }));
    assert.equal(
        sortEvents(events, now)
            .map((event) => event.id)
            .join(' '),
        'running next later recent old'
    );
});

test('an available day needs an end time after its start time', () => {
    const { checkWeeklyRow } = load('booking-manage.js', ['checkWeeklyRow']);
    const check = (start, end, checked = true) => {
        const inputs = [element({ value: start }), element({ value: end })];
        const error = element({ id: 'weekly-error-1' });
        const row = {
            querySelectorAll: () => inputs,
            querySelector: (selector) => (selector === '.weekly-error' ? error : { checked }),
        };
        const valid = checkWeeklyRow(row);
        assert.equal(error.hidden, valid);
        assert.equal(inputs[1].attributes['aria-invalid'], String(!valid));
        assert.equal(inputs[1].attributes['aria-describedby'], valid ? undefined : error.id);
        return valid;
    };
    assert.equal(check('09:00', '17:00'), true);
    assert.equal(check('09:00', '09:00'), false);
    assert.equal(check('17:00', '09:00'), false);
    assert.equal(check('', '09:00'), false);
    assert.equal(check('17:00', '09:00', false), true);
});
