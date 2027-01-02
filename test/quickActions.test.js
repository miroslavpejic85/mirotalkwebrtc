'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { i18nGlobals } = require('./helpers/i18n');

function load(file, names, context) {
    const source = fs.readFileSync(path.join(__dirname, '../frontend/js', file), 'utf8');
    for (const name of names) {
        const match = source.match(new RegExp(`^(?:async )?function ${name}\\([\\s\\S]*?^}`, 'm'));
        assert.ok(match, `${name} not found in ${file}`);
        vm.runInNewContext(match[0], context);
    }
    return context;
}

async function share({ isMobile = true, nativeShare } = {}) {
    const result = { copied: [], toasts: [] };
    const context = load('client.js', ['shareLink'], {
        isMobile,
        console: { error() {} },
        navigator: { share: nativeShare, clipboard: { writeText: async (url) => result.copied.push(url) } },
        popupMessage: (type, message) => result.toasts.push(message),
    });
    await context.shareLink('https://example.com/event/a', 'Link copied', 'Launch');
    return result;
}

test('phones open the share sheet with the title and the link', async () => {
    const shared = [];
    const result = await share({ nativeShare: async (data) => shared.push({ ...data }) });
    assert.deepEqual(shared, [{ title: 'Launch', url: 'https://example.com/event/a' }]);
    assert.deepEqual(result, { copied: [], toasts: [] });
});

test('closing the share sheet does nothing more', async () => {
    const nativeShare = async () => {
        throw Object.assign(new Error('closed'), { name: 'AbortError' });
    };
    assert.deepEqual(await share({ nativeShare }), { copied: [], toasts: [] });
});

test('the link is copied on computers and when sharing is missing or refused', async () => {
    const refused = async () => {
        throw Object.assign(new Error('refused'), { name: 'NotAllowedError' });
    };
    for (const options of [{ isMobile: false, nativeShare: assert.fail }, {}, { nativeShare: refused }]) {
        assert.deepEqual(await share(options), { copied: ['https://example.com/event/a'], toasts: ['Link copied'] });
    }
});

function publish({ editing = '', fail = false } = {}) {
    const elements = { 'event-id': { value: editing }, 'event-published': { checked: false } };
    const state = { sent: [], messages: [], refreshed: 0, snapshots: 0, elements, button: {} };
    const context = load('events-manage.js', ['eventLocalParts', 'publishEvent'], {
        ...i18nGlobals(),
        document: { getElementById: (id) => elements[id] },
        eventUpdate: async (id, data) => {
            state.sent.push({ id, ...data });
            if (fail) throw { response: { data: { message: 'Event not found' } } };
        },
        handlePaidPlanError: () => false,
        collectEventFormState: () => ({ title: 'Launch' }),
        savedEventFormSnapshot: '{"title":"Launch"}',
        captureEventFormSnapshot: () => state.snapshots++,
        updateRegistrationFields() {},
        queueEventDraftSave() {},
        findLinkedRoomId: () => null,
        popupMessage: (type, message) => state.messages.push([type, message]),
        refreshEvents: async () => state.refreshed++,
    });
    const event = {
        id: 'e1',
        title: 'Launch',
        description: '',
        imageUrl: '',
        startAt: '2099-02-01T09:30:00Z',
        timezone: 'Europe/Rome',
        duration: 60,
        registrationEnabled: true,
        capacity: 50,
    };
    return context.publishEvent(event, state.button).then(() => state);
}

test('publishing a draft keeps its local time and sends no registration settings', async () => {
    const state = await publish();
    assert.deepEqual(state.sent, [
        {
            id: 'e1',
            title: 'Launch',
            description: '',
            imageUrl: '',
            date: '2099-02-01',
            time: '10:30',
            timezone: 'Europe/Rome',
            duration: 60,
            published: true,
        },
    ]);
    assert.deepEqual(state.messages, [['toast', 'Event published']]);
    assert.equal(state.refreshed, 1);
    assert.equal(state.elements['event-published'].checked, false);
});

test('publishing the event open in the form also turns it on there', async () => {
    const state = await publish({ editing: 'e1' });
    assert.equal(state.elements['event-published'].checked, true);
    assert.equal(state.snapshots, 1);
});

test('a failed publish shows the reason and can be tried again', async () => {
    const state = await publish({ fail: true });
    assert.deepEqual(state.messages, [['error', 'Event not found']]);
    assert.equal(state.button.disabled, false);
    assert.equal(state.refreshed, 0);
});
