'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

process.env.JWT_KEY = process.env.JWT_KEY || 'event-registration-test';
process.env.SERVER_URL = 'https://cloud.example.com';

const EmailInvitation = require('../backend/models/emailInvitation');
const Event = require('../backend/models/event');
const EventRegistration = require('../backend/models/eventRegistration');
const Room = require('../backend/models/room');
const User = require('../backend/models/users');
const Webhook = require('../backend/models/webhook');
const WebhookDelivery = require('../backend/models/webhookDelivery');
const { getCalendarAudience } = require('../backend/lib/calendarLifecycle');
const { getPublicEvent, registrationInput } = require('../backend/controllers/events');
const { getRegistration, registerForEvent } = require('../backend/controllers/eventRegistrations');
const { cancelRegistration, registrationToken } = require('../backend/lib/eventRegistrations');
const { buildEventReminders, tick } = require('../backend/lib/eventReminders');
const { redactString } = require('../backend/common/redact');

const EVENT_ID = 'a'.repeat(24);
const REGISTRATION_ID = 'b'.repeat(24);
const HOUR = 3600000;

const query = (value) => {
    const promise = Promise.resolve(value);
    promise.select = promise.sort = () => query(value);
    promise.lean = () => promise;
    return promise;
};

// Small in-memory database with the operations used by the registration code.
function setup(t, { event = {}, registrations = [] } = {}) {
    const state = {
        event: {
            _id: EVENT_ID,
            userId: 'host_1',
            roomId: 'room_1',
            slug: 'launch',
            title: 'Launch',
            startAt: new Date(Date.now() + 48 * HOUR),
            timezone: 'UTC',
            duration: 60,
            roomType: 'P2P',
            published: true,
            registrationEnabled: true,
            capacity: null,
            registeredCount: registrations.filter((item) => item.status === 'confirmed').length,
            reminders: [],
            ...event,
        },
        room: { _id: 'room_1', type: 'P2P', room: 'event-secret', calendarUid: 'uid-1', calendarSequence: 0 },
        registrations,
        emails: [],
        webhooks: [],
    };
    const mock = (model, method, implementation) => t.mock.method(model, method, implementation);

    mock(User, 'findById', () => query({ username: 'Miroslav', active: true, role: 'admin' }));
    mock(Room, 'findById', () => query(state.room));
    mock(Room, 'findByIdAndUpdate', (_id, update) => {
        state.room.calendarSequence += update.$inc.calendarSequence;
        return query({ ...state.room });
    });
    mock(Event, 'findOne', () => query(state.event));
    mock(Event, 'findById', () => query(state.event));
    mock(Event, 'find', () => query([structuredClone(state.event)]));
    mock(Event, 'updateOne', async (filter, update, options) => {
        if (options?.arrayFilters) {
            const due = options.arrayFilters[0]['item.scheduledFor'].getTime();
            const reminder = state.event.reminders.find(
                (item) => item.status === 'pending' && item.scheduledFor.getTime() === due
            );
            if (!reminder) return { modifiedCount: 0 };
            reminder.status = update.$set['reminders.$[item].status'];
            return { modifiedCount: 1 };
        }
        const { $not: full, $gt: above } = filter.registeredCount;
        if (full && state.event.registeredCount >= full.$gte) return { modifiedCount: 0 };
        if (above !== undefined && state.event.registeredCount <= above) return { modifiedCount: 0 };
        state.event.registeredCount += update.$inc.registeredCount;
        return { modifiedCount: 1 };
    });
    const findRegistration = (filter) =>
        registrations.find(
            (item) =>
                (!filter._id || item._id === filter._id) &&
                (!filter.email || item.email === filter.email) &&
                (!filter.status || item.status === filter.status)
        ) || null;
    mock(EventRegistration, 'findOne', (filter) => query(findRegistration(filter)));
    mock(EventRegistration, 'findById', (id) => query(findRegistration({ _id: id })));
    mock(EventRegistration, 'find', (filter) => query(registrations.filter((item) => item.status === filter.status)));
    mock(EventRegistration, 'findOneAndUpdate', (filter, update) => {
        const registration = findRegistration(filter);
        return query(registration && Object.assign(registration, update.$set));
    });
    mock(EventRegistration, 'create', async (data) => {
        const registration = { _id: REGISTRATION_ID, status: 'confirmed', ...data };
        registrations.push(registration);
        return registration;
    });
    mock(Webhook, 'find', () => query([{ _id: 'c'.repeat(24) }]));
    mock(WebhookDelivery, 'insertMany', async (items) =>
        state.webhooks.push(...items.map(({ body }) => JSON.parse(body)))
    );
    mock(EmailInvitation, 'countDocuments', async () => 0);
    mock(EmailInvitation, 'updateMany', async () => ({}));
    mock(EmailInvitation, 'insertMany', async (jobs) => {
        state.emails.push(...jobs);
        return jobs;
    });
    return state;
}

async function call(handler, { params = { slug: 'launch' }, body = {} } = {}) {
    const res = {
        statusCode: 200,
        status(code) {
            this.statusCode = code;
            return this;
        },
        json(value) {
            this.body = value;
            return this;
        },
    };
    await handler({ params, body }, res);
    return res;
}

const ada = { name: 'Ada', email: 'Ada@Example.com' };
const registration = (fields) => ({
    _id: REGISTRATION_ID,
    eventId: EVENT_ID,
    name: 'Ada',
    email: 'ada@example.com',
    status: 'confirmed',
    ...fields,
});

test('the public page shows the join link only without registration', async (t) => {
    const state = setup(t, { event: { capacity: 3, registeredCount: 1 } });

    const withRegistration = (await call(getPublicEvent)).body;
    assert.doesNotMatch(JSON.stringify(withRegistration), /event-secret/);
    assert.deepEqual(withRegistration.registration, { enabled: true, full: false, questions: [], seatsLeft: 2 });

    state.event.registrationEnabled = false;
    const open = (await call(getPublicEvent)).body;
    assert.match(open.roomUrl, /event-secret/);
    assert.equal(open.registration.enabled, false);
});

test('registering takes a seat and sends the join link only by email', async (t) => {
    const state = setup(t, { event: { capacity: 1 } });

    const response = await call(registerForEvent, { body: ada });

    assert.equal(response.statusCode, 201);
    assert.doesNotMatch(JSON.stringify(response.body), /event-secret|registration\//);
    assert.equal(state.event.registeredCount, 1);
    assert.equal(state.emails.length, 1);
    assert.equal(state.emails[0].recipient, 'ada@example.com');
    assert.match(state.emails[0].roomUrl, /event-secret/);
    assert.match(state.emails[0].message, /https:\/\/cloud\.example\.com\/event\/registration\/b{24}[a-f0-9]{64}$/);

    const full = await call(registerForEvent, { body: { name: 'Bob', email: 'bob@example.com' } });
    assert.equal(full.statusCode, 409);
    assert.equal(full.body.message, 'This event is full');
    assert.equal(state.emails.length, 1);
});

test('registration saves the answers and takes no seat while a required one is missing', async (t) => {
    const questions = [{ id: 'aaaaaaaa', label: 'Company', type: 'text', required: true }];
    const state = setup(t, { event: { questions } });
    assert.deepEqual((await call(getPublicEvent)).body.registration.questions, questions);

    const missing = await call(registerForEvent, { body: ada });
    assert.equal(missing.statusCode, 400);
    assert.equal(missing.body.message, 'Please answer: Company');
    assert.equal(state.event.registeredCount, 0);

    await call(registerForEvent, { body: { ...ada, answers: { aaaaaaaa: 'Acme' } } });
    assert.deepEqual(state.registrations[0].answers, [{ label: 'Company', value: 'Acme' }]);
    assert.equal(state.webhooks.length, 1);
    assert.equal(state.webhooks[0].event, 'registration.created');
    assert.deepEqual(state.webhooks[0].data.registration.answers, [{ question: 'Company', answer: 'Acme' }]);
});

test('registering twice gives the same answer, sends the email again and takes no second seat', async (t) => {
    const state = setup(t, { event: { capacity: 1 } });

    const first = await call(registerForEvent, { body: ada });
    const second = await call(registerForEvent, { body: ada });

    assert.deepEqual([second.statusCode, second.body], [first.statusCode, first.body]);
    assert.equal(state.event.registeredCount, 1);
    assert.equal(state.registrations.length, 1);
    assert.equal(state.webhooks.length, 1);
    assert.equal(state.emails[1].message, state.emails[0].message);
});

test('a failed confirmation email gives the seat back', async (t) => {
    const state = setup(t, { event: { capacity: 1 } });
    t.mock.method(EmailInvitation, 'insertMany', async () => Promise.reject(new Error('database unavailable')));
    t.mock.method(EventRegistration, 'updateOne', async (_filter, update) =>
        Object.assign(state.registrations[0], update.$set)
    );

    assert.equal((await call(registerForEvent, { body: ada })).statusCode, 400);
    assert.equal(state.event.registeredCount, 0);
    assert.equal(state.registrations[0].status, 'canceled');
});

test('registration is refused for invalid details, ended events and events without registration', async (t) => {
    const state = setup(t);
    assert.equal((await call(registerForEvent, { body: { name: '', email: ada.email } })).statusCode, 400);
    assert.equal((await call(registerForEvent, { body: { name: 'Ada', email: 'ada' } })).statusCode, 400);

    state.event.startAt = new Date(Date.now() - 2 * HOUR);
    assert.equal((await call(registerForEvent, { body: ada })).body.message, 'This event has already ended');
    state.event.registrationEnabled = false;
    assert.equal((await call(registerForEvent, { body: ada })).statusCode, 409);
    assert.equal(state.emails.length, 0);
});

test('canceling frees the seat, emails only that person and hides the join link', async (t) => {
    const state = setup(t, {
        registrations: [registration(), registration({ _id: 'other', email: 'bob@example.com' })],
    });
    const params = { token: registrationToken({ _id: REGISTRATION_ID }) };
    assert.match((await call(getRegistration, { params })).body.event.roomUrl, /event-secret/);

    await cancelRegistration(REGISTRATION_ID, 'host');
    assert.equal(await cancelRegistration(REGISTRATION_ID, 'host'), null);
    assert.deepEqual(
        state.webhooks.map(({ event, data }) => [event, data.registration.status, data.registration.canceledBy]),
        [['registration.canceled', 'canceled', 'host']]
    );

    assert.equal(state.event.registeredCount, 1);
    assert.deepEqual(
        state.emails.map(({ kind, recipient }) => [kind, recipient]),
        [['cancellation', 'ada@example.com']]
    );
    const { body } = await call(getRegistration, { params });
    assert.equal(body.status, 'canceled');
    assert.equal(body.event.roomUrl, '');
});

test('registering again after canceling brings the event back to the calendar', async (t) => {
    const state = setup(t, { registrations: [registration()] });
    await cancelRegistration(REGISTRATION_ID);
    await call(registerForEvent, { body: ada });

    assert.equal(state.event.registeredCount, 1);
    const [cancellation, invitation] = state.emails;
    assert.equal(invitation.kind, 'invitation');
    assert.ok(invitation.calendarSequence > cancellation.calendarSequence);
});

test('registration links cannot be guessed or changed, and stay out of the logs', async (t) => {
    setup(t, { registrations: [registration()] });
    const token = registrationToken({ _id: REGISTRATION_ID });
    const changed = `${token.slice(0, -1)}${token.endsWith('0') ? '1' : '0'}`;
    for (const invalid of [changed, REGISTRATION_ID, `${'c'.repeat(24)}${token.slice(24)}`, '']) {
        assert.equal((await call(getRegistration, { params: { token: invalid } })).statusCode, 404);
    }
    assert.equal(redactString(`/event/registration/${token}`), '/event/registration/***');
    assert.equal(redactString(`/api/v1/events/registration/${token}/cancel`), '/api/v1/events/registration/***/cancel');
});

test('event changes reach attendees, but not the ones who canceled', async (t) => {
    const job = (kind, recipient) => ({ kind, recipient, inviterName: 'Miroslav' });
    t.mock.method(EmailInvitation, 'find', () =>
        query([
            job('invitation', 'ada@example.com'),
            job('invitation', 'bob@example.com'),
            job('invitation', 'eve@example.com'),
            job('cancellation', 'bob@example.com'),
            job('cancellation', 'eve@example.com'),
            job('invitation', 'eve@example.com'),
        ])
    );
    const room = { _id: 'room_1', calendarUid: 'uid-1', calendarRecipients: ['bob@example.com'] };

    const { recipients } = await getCalendarAudience(room, true);

    assert.deepEqual(recipients.sort(), ['ada@example.com', 'eve@example.com']);
});

test('each reminder is sent once to the people registered at that moment', async (t) => {
    const startAt = new Date(Date.now() + 48 * HOUR);
    const state = setup(t, {
        event: { startAt, reminders: buildEventReminders(startAt) },
        registrations: [
            registration(),
            registration({ _id: 'c'.repeat(24), email: 'bob@example.com', status: 'canceled' }),
        ],
    });
    const at = (hoursBefore) => new Date(startAt.getTime() - hoursBefore * HOUR);

    assert.equal(await tick(at(25)), 0);
    assert.equal(await tick(at(24)), 1);
    assert.equal(await tick(at(23)), 0);
    assert.equal(await tick(at(1)), 1);
    assert.deepEqual(
        state.emails.map(({ kind, recipient }) => [kind, recipient]),
        [
            ['reminder', 'ada@example.com'],
            ['reminder', 'ada@example.com'],
        ]
    );
    assert.match(state.emails[0].subject, /^Reminder: Launch tomorrow - /);
});

test('registration settings are validated and keep their value when left out', (t) => {
    const previous = process.env.EMAIL_INVITATION_SERVER_SIDE;
    t.after(() => {
        if (previous === undefined) delete process.env.EMAIL_INVITATION_SERVER_SIDE;
        else process.env.EMAIL_INVITATION_SERVER_SIDE = previous;
    });
    process.env.EMAIL_INVITATION_SERVER_SIDE = 'true';
    const current = { registrationEnabled: true, capacity: 20 };

    assert.deepEqual(registrationInput({}), { registrationEnabled: false, capacity: null });
    assert.deepEqual(registrationInput({}, current), current);
    assert.deepEqual(registrationInput({ registrationEnabled: true, capacity: '' }, current), {
        registrationEnabled: true,
        capacity: null,
    });
    for (const capacity of [0, -1, 1.5, 'many', 1e9]) {
        assert.match(registrationInput({ registrationEnabled: true, capacity }).error, /^Seats must be/);
    }

    process.env.EMAIL_INVITATION_SERVER_SIDE = 'false';
    assert.match(registrationInput({ registrationEnabled: true }).error, /server-side email invitations/);
    assert.equal(registrationInput({ registrationEnabled: false }, current).registrationEnabled, false);
});
