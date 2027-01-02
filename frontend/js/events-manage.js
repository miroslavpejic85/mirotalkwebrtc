'use strict';

let managedEvents = [];
let eventsLoaded = false;
let eventsCanManage = true;
let hostEventTheme = 'light';
let eventQuestions; // created with the form, see loadEvents
let savedEventFormSnapshot = '';
let eventDraftTimer = null;
let eventDraftRestored = false;
const EVENT_DRAFT_SAVE_DELAY_MS = 450;

function eventDraftStorageKey() {
    return `managedEventDraft:${userId || 'anonymous'}`;
}

function clearEventDraft() {
    clearTimeout(eventDraftTimer);
    eventDraftTimer = null;
    try {
        window.localStorage.removeItem(eventDraftStorageKey());
    } catch (error) {
        console.warn('[Event draft] Unable to clear draft', error?.message || error);
    }
}

function collectEventFormState() {
    if (!eventQuestions) return null;
    return {
        id: document.getElementById('event-id').value,
        title: document.getElementById('event-name').value,
        description: document.getElementById('event-description').value,
        imageUrl: document.getElementById('event-image-url').value,
        date: document.getElementById('event-date').value,
        time: document.getElementById('event-time').value,
        timezone: document.getElementById('event-timezone').value,
        duration: Number(document.getElementById('event-duration').value),
        roomType: document.getElementById('event-room-type').value,
        theme: document.querySelector('input[name="event-theme"]:checked')?.value || 'light',
        published: document.getElementById('event-published').checked,
        registrationEnabled: document.getElementById('event-registration').checked,
        capacity: document.getElementById('event-capacity').value,
        questions: eventQuestions.get(),
    };
}

function captureEventFormSnapshot() {
    const state = collectEventFormState();
    savedEventFormSnapshot = state ? JSON.stringify(state) : '';
}

function saveEventDraftNow() {
    if (!eventsLoaded || !eventQuestions) return;
    const snapshot = collectEventFormState();
    if (!snapshot) return;
    if (JSON.stringify(snapshot) === savedEventFormSnapshot) return clearEventDraft();
    try {
        window.localStorage.setItem(eventDraftStorageKey(), JSON.stringify({ form: snapshot }));
    } catch (error) {
        console.warn('[Event draft] Unable to save draft', error?.message || error);
    }
}

function queueEventDraftSave() {
    clearTimeout(eventDraftTimer);
    eventDraftTimer = setTimeout(saveEventDraftNow, EVENT_DRAFT_SAVE_DELAY_MS);
}

function normalizeEventDraft(data) {
    const source = data && typeof data === 'object' && data.form && typeof data.form === 'object' ? data.form : data;
    if (!source || typeof source !== 'object') return null;
    const questions = Array.isArray(source.questions)
        ? source.questions
              .filter((question) => question && typeof question === 'object')
              .map((question) => ({
                  id: typeof question.id === 'string' ? question.id : undefined,
                  label: typeof question.label === 'string' ? question.label : '',
                  type: ['text', 'longText', 'choice'].includes(question.type) ? question.type : 'text',
                  required: question.required === true,
                  choices: Array.isArray(question.choices)
                      ? question.choices.filter((choice) => typeof choice === 'string')
                      : undefined,
              }))
        : [];
    return {
        id: typeof source.id === 'string' ? source.id : '',
        title: typeof source.title === 'string' ? source.title : '',
        description: typeof source.description === 'string' ? source.description : '',
        imageUrl: typeof source.imageUrl === 'string' ? source.imageUrl : '',
        date: typeof source.date === 'string' ? source.date : '',
        time: typeof source.time === 'string' ? source.time : '',
        timezone: typeof source.timezone === 'string' ? source.timezone : '',
        duration: Number.isFinite(Number(source.duration)) ? Number(source.duration) : 60,
        roomType: typeof source.roomType === 'string' ? source.roomType : 'SFU',
        theme: typeof source.theme === 'string' ? source.theme : 'light',
        published: source.published !== false,
        registrationEnabled: source.registrationEnabled === true,
        capacity: typeof source.capacity === 'string' ? source.capacity : '',
        questions,
    };
}

function applyEventFormState(state, { keepId = false } = {}) {
    document.getElementById('event-id').value = keepId ? state.id : '';
    document.getElementById('event-name').value = state.title;
    document.getElementById('event-description').value = state.description;
    document.getElementById('event-image-url').value = state.imageUrl;
    document.getElementById('event-date')._flatpickr?.setDate(state.date, false);
    document.getElementById('event-time')._flatpickr?.setDate(state.time, false);
    renderEventTimezones(state.timezone);
    document.getElementById('event-duration').value = String(state.duration);
    document.getElementById('event-room-type').value = state.roomType;
    setEventTheme(state.theme);
    document.getElementById('event-published').checked = state.published;
    document.getElementById('event-registration').checked = state.registrationEnabled;
    document.getElementById('event-capacity').value = state.capacity;
    eventQuestions.set(state.questions);
    updateRegistrationFields();
}

function restoreEventDraftIfAvailable() {
    let raw;
    try {
        raw = window.localStorage.getItem(eventDraftStorageKey());
    } catch (error) {
        console.warn('[Event draft] Unable to read draft', error?.message || error);
        return;
    }
    if (!raw) return;

    let parsed;
    try {
        parsed = JSON.parse(raw);
    } catch {
        return clearEventDraft();
    }

    const draft = normalizeEventDraft(parsed);
    if (!draft) return clearEventDraft();
    if (JSON.stringify(draft) === savedEventFormSnapshot) return clearEventDraft();

    const existing = draft.id && managedEvents.find((event) => event.id === draft.id);
    if (existing && eventsCanManage) editEvent(existing, { preserveDraft: true });
    else resetEventForm({ clearDraft: false });
    applyEventFormState(draft, { keepId: !!existing });
    queueEventDraftSave();
}

function applyEventPlanAccess(canManage) {
    eventsCanManage = canManage;
    document.getElementById('events-premium-notice').hidden = canManage;
    renderPaidPlanButton('events-view-plans');
    document.getElementById('events-premium-badge').hidden = canManage;
    document.getElementById('event-form').classList.toggle('is-locked', !canManage);
    document
        .querySelectorAll('#event-form input, #event-form textarea, #event-form select, #event-form button')
        .forEach((control) => {
            control.disabled = !canManage;
        });
    updateRegistrationFields();
}

// Registration sends the join link by email, so it needs the server-side invitations.
function updateRegistrationFields() {
    const available = !!config?.EMAIL_INVITATION?.serverSide;
    const checkbox = document.getElementById('event-registration');
    // A registration turned on before the emails were disabled can still be turned off.
    checkbox.disabled = !eventsCanManage || (!available && !checkbox.checked);
    document.getElementById('event-capacity-field').hidden = !checkbox.checked;
    document.getElementById('event-questions').hidden = !checkbox.checked;
    const published = document.getElementById('event-published').checked;
    const publishedHint = document.getElementById('event-published-hint');
    publishedHint.textContent = published ? t('client.anyoneWithTheLinkCanView') : t('client.draftEventHint');
    publishedHint.hidden = published && checkbox.checked;
    document.getElementById('event-registration-hint').textContent = available
        ? t('client.requireRegistrationHint')
        : t('client.registrationNeedsEmail');
}

function eventPublicUrl(event) {
    return `${window.location.origin}/event/${encodeURIComponent(event.slug)}`;
}

function renderEventTimezones(selected) {
    const select = document.getElementById('event-timezone');
    let zones;
    try {
        zones = Intl.supportedValuesOf('timeZone');
    } catch (_) {
        zones = ['UTC', 'America/New_York', 'Europe/London', 'Europe/Rome', 'Asia/Tokyo'];
    }
    const local = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    if (!zones.includes('UTC')) zones.unshift('UTC');
    select.innerHTML = zones.map((zone) => `<option value="${zone}">${zone.replaceAll('_', ' ')}</option>`).join('');
    select.value = selected || local;
}

function initEventFlatpickr() {
    const dateInput = document.getElementById('event-date');
    const timeInput = document.getElementById('event-time');
    const onReady = getFlatpickrOnReady();
    if (!dateInput._flatpickr) {
        flatpickr(dateInput, {
            dateFormat: 'Y-m-d',
            minDate: 'today',
            allowInput: true,
            disableMobile: true,
            onReady,
        });
    }
    if (!timeInput._flatpickr) {
        flatpickr(timeInput, {
            enableTime: true,
            noCalendar: true,
            dateFormat: 'H:i',
            time_24hr: true,
            minuteIncrement: 5,
            allowInput: true,
            disableMobile: true,
            onReady,
        });
    }
}

function setEventTheme(theme) {
    const option = document.querySelector(`input[name="event-theme"][value="${theme || 'light'}"]`);
    if (option) option.checked = true;
}

// New events start with the theme of the host's booking page.
async function loadHostEventTheme() {
    try {
        hostEventTheme = (await bookingGetProfile()).theme || 'light';
    } catch (_) {
        hostEventTheme = 'light';
    }
}

function resetEventForm({ clearDraft = true } = {}) {
    document.getElementById('event-form').reset();
    document.getElementById('event-id').value = '';
    document.getElementById('event-form-title').textContent = t('common.createEvent');
    document.getElementById('event-save').innerHTML = `<i class="uil uil-check"></i> ${t('common.createEvent')}`;
    document.getElementById('event-cancel').hidden = true;
    document.getElementById('event-published').checked = true;
    document.getElementById('event-duration').value = '60';
    document.getElementById('event-room-type').value = 'SFU';
    document.getElementById('event-date')._flatpickr?.setDate(new Date().toISOString().slice(0, 10), false);
    document.getElementById('event-time')._flatpickr?.setDate(currentTimeHHmmRoundedTo5(), false);
    setEventTheme(bookingProfile?.theme || hostEventTheme);
    renderEventTimezones();
    eventQuestions.set([]);
    updateRegistrationFields();
    captureEventFormSnapshot();
    if (clearDraft) clearEventDraft();
}

function eventLocalParts(event) {
    const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: event.timezone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
    }).formatToParts(new Date(event.startAt));
    const values = Object.fromEntries(
        parts.filter((part) => part.type !== 'literal').map((part) => [part.type, part.value])
    );
    return { date: `${values.year}-${values.month}-${values.day}`, time: `${values.hour}:${values.minute}` };
}

function editEvent(event, { preserveDraft = false } = {}) {
    if (!requirePaidPlan('events')) return;
    const local = eventLocalParts(event);
    document.getElementById('event-id').value = event.id;
    document.getElementById('event-name').value = event.title;
    document.getElementById('event-description').value = event.description || '';
    document.getElementById('event-image-url').value = event.imageUrl || '';
    document.getElementById('event-date')._flatpickr.setDate(local.date, false);
    document.getElementById('event-time')._flatpickr.setDate(local.time, false);
    renderEventTimezones(event.timezone);
    document.getElementById('event-duration').value = String(event.duration);
    document.getElementById('event-room-type').value = event.roomType;
    setEventTheme(event.theme);
    document.getElementById('event-published').checked = event.published;
    document.getElementById('event-registration').checked = event.registrationEnabled;
    document.getElementById('event-capacity').value = event.capacity || '';
    eventQuestions.set(event.questions);
    updateRegistrationFields();
    document.getElementById('event-form-title').textContent = t('events.editEvent');
    document.getElementById('event-save').innerHTML = `<i class="uil uil-check"></i> ${t('events.saveChanges')}`;
    document.getElementById('event-cancel').hidden = false;
    captureEventFormSnapshot();
    if (!preserveDraft) clearEventDraft();
    document.getElementById('event-name').focus();
}

function hasEventEnded(event, now = Date.now()) {
    return new Date(event.startAt).getTime() + event.duration * 60000 < now;
}

// Upcoming events first, the next one on top; then the ended ones, the latest on top.
function sortEvents(events, now = Date.now()) {
    return [...events].sort((a, b) => {
        const ended = hasEventEnded(a, now);
        if (ended !== hasEventEnded(b, now)) return ended ? 1 : -1;
        const byDate = new Date(a.startAt) - new Date(b.startAt);
        return ended ? -byDate : byDate;
    });
}

function renderEvents() {
    const list = document.getElementById('events-list');
    if (!managedEvents.length) {
        list.innerHTML = `<div class="booking-empty"><i class="uil uil-calendar-slash"></i><strong>${t('events.noEventsYet')}</strong><span>${t('events.createAnEventToGetA')}</span></div>`;
        return;
    }
    const shareLabel = isMobile ? t('client.share') : t('events.copyPublicLink');
    list.innerHTML = managedEvents
        .map((event) => {
            const when = new Intl.DateTimeFormat(getLocale(), {
                weekday: 'short',
                month: 'short',
                day: 'numeric',
                hour: 'numeric',
                minute: '2-digit',
            }).format(new Date(event.startAt));
            const ended = hasEventEnded(event);
            const publicActions = event.published
                ? `<button type="button" data-action="share" data-tippy-content="${shareLabel}" aria-label="${shareLabel}"><i class="uil ${isMobile ? 'uil-share-alt' : 'uil-link'}"></i></button>
                    <button type="button" data-action="open" data-tippy-content="${t('events.openPublicPage')}" aria-label="${t('events.openPublicPage')}"><i class="uil uil-external-link-alt"></i></button>`
                : ended
                  ? ''
                  : `<button type="button" class="event-publish" data-action="publish"><i class="uil uil-megaphone"></i> ${t('events.publish')}</button>`;
            const hasAttendees = event.registrationEnabled || event.registeredCount > 0;
            const registered = event.capacity ? `${event.registeredCount} / ${event.capacity}` : event.registeredCount;
            const attendeesAction = hasAttendees
                ? `<button type="button" data-action="attendees" data-tippy-content="${t('client.attendees')}" aria-label="${t('client.attendees')}"><i class="uil uil-users-alt"></i></button>`
                : '';
            return `<article class="event-item ${ended ? 'is-ended' : ''}" data-event-id="${escapeHtml(event.id)}">
                <div class="event-item-top"><span class="event-service">${escapeHtml(event.roomType)}</span><span class="event-item-badges">${ended ? `<span class="event-status is-draft">${t('events.ended')}</span>` : ''}<span class="event-status ${event.published ? '' : 'is-draft'}">${event.published ? t('events.public') : t('events.draft')}</span></span></div>
                <h3>${escapeHtml(event.title)}</h3>
                <p><i class="uil uil-calendar-alt"></i> ${escapeHtml(when)} · ${t('common.minutesAbbr', { value: event.duration })}</p>
                ${hasAttendees ? `<p><i class="uil uil-users-alt"></i> ${t('events.registeredValue', { value: registered })}</p>` : ''}
                <div class="event-item-actions">
                    <button type="button" class="action-icon action-primary" data-action="join" data-tippy-content="${t('common.joinMeeting')}" aria-label="${t('common.joinMeeting')}"><i class="uil uil-video"></i><span class="action-label">${t('common.join')}</span></button>
                    ${attendeesAction}
                    ${publicActions}
                    <button type="button" data-action="edit" data-tippy-content="${t('events.editEvent')}" aria-label="${t('events.editEvent')}"><i class="uil uil-pen"></i></button>
                    <button type="button" class="action-icon danger" data-action="delete" data-tippy-content="${t('events.deleteEvent')}" aria-label="${t('events.deleteEvent')}"><i class="uil uil-trash-alt"></i></button>
                </div>
            </article>`;
        })
        .join('');
}

// Publishes a draft from its card. The API keeps the settings that are not sent, such as registration.
async function publishEvent(event, button) {
    button.disabled = true;
    try {
        await eventUpdate(event.id, {
            title: event.title,
            description: event.description,
            imageUrl: event.imageUrl,
            ...eventLocalParts(event),
            timezone: event.timezone,
            duration: event.duration,
            published: true,
        });
    } catch (error) {
        button.disabled = false;
        if (handlePaidPlanError(error, 'events')) return;
        return popupMessage('error', tServer(error.response?.data?.message) || t('events.unableToSaveEvent'));
    }
    // Saving the same event from the form must not turn it back into a draft.
    if (document.getElementById('event-id').value === event.id) {
        const unchanged = JSON.stringify(collectEventFormState()) === savedEventFormSnapshot;
        document.getElementById('event-published').checked = true;
        updateRegistrationFields();
        if (unchanged) captureEventFormSnapshot();
        queueEventDraftSave();
    }
    popupMessage('toast', t('events.eventPublished'));
    const roomId = findLinkedRoomId('event', event.id);
    if (roomId) refreshRoomRow(roomId);
    await refreshEvents();
}

// Names come from strangers: a leading =, +, - or @ would run as a formula in a spreadsheet.
function csvCell(value) {
    const text = String(value ?? '').replace(/^(?=[=+\-@\t\r])/, "'");
    return `"${text.replaceAll('"', '""')}"`;
}

function downloadAttendeesCsv(event, attendees) {
    // One column per question, including the ones asked before the host changed them.
    const questions = new Set([
        ...event.questions.map((question) => question.label),
        ...attendees.flatMap((attendee) => attendee.answers.map((answer) => answer.label)),
    ]);
    const answerTo = (attendee, question) => attendee.answers.find((answer) => answer.label === question)?.value;
    const rows = [
        [t('booking.name'), t('common.email'), t('events.registeredAt'), ...questions],
        ...attendees.map((attendee) => [
            attendee.name,
            attendee.email,
            attendee.registeredAt,
            ...[...questions].map((question) => answerTo(attendee, question)),
        ]),
    ];
    // The BOM makes Excel read the file as UTF-8.
    const content = `\uFEFF${rows.map((row) => row.map(csvCell).join(',')).join('\r\n')}\r\n`;
    const url = URL.createObjectURL(new Blob([content], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `${event.slug}-attendees.csv`;
    link.click();
    URL.revokeObjectURL(url);
}

function buildAttendeesContent(attendees) {
    const root = document.createElement('div');
    root.className = 'inv-history';
    if (!attendees.length) {
        root.innerHTML = `<div class="inv-history-empty"><i class="uil uil-users-alt"></i><span>${t('events.noAttendeesYet')}</span></div>`;
        return root;
    }
    const date = new Intl.DateTimeFormat(getLocale(), { dateStyle: 'medium', timeStyle: 'short' });
    const removeLabel = t('events.removeAttendee');
    root.innerHTML = `<p class="event-attendees-count">${t('events.registeredValue', { value: attendees.length })}</p>
    <div class="inv-history-table-wrap"><table class="inv-history-table event-attendees">
        <thead><tr><th>${t('booking.name')}</th><th>${t('common.email')}</th><th>${t('events.registeredAt')}</th><th></th></tr></thead>
        <tbody>${attendees
            .map(
                (attendee) => `<tr class="event-attendee">
                    <td>${escapeHtml(attendee.name)}</td>
                    <td>${escapeHtml(attendee.email)}</td>
                    <td>${escapeHtml(date.format(new Date(attendee.registeredAt)))}</td>
                    <td><button type="button" class="event-attendee-remove" data-attendee-id="${escapeHtml(attendee.id)}" aria-label="${removeLabel}: ${escapeHtml(attendee.name)}" title="${removeLabel}"><i class="uil uil-trash-alt"></i></button></td>
                </tr>${attendee.answers.length ? `<tr class="event-attendee-answers"><td colspan="4">${guestAnswersHtml(attendee.answers)}</td></tr>` : ''}`
            )
            .join('')}</tbody>
    </table></div>`;
    return root;
}

async function removeEventAttendee(event, attendee) {
    const result = await Swal.fire({
        position: 'top',
        title: t('events.removeAttendee'),
        text: t('events.removeAttendeeText', { name: attendee.name }),
        icon: 'warning',
        showCancelButton: true,
        focusCancel: true,
        customClass: { confirmButton: 'swal-action-danger' },
        confirmButtonText: t('events.removeAttendee'),
        cancelButtonText: t('common.cancel'),
    });
    if (result.isConfirmed) {
        try {
            await eventAttendeeRemove(event.id, attendee.id);
            popupMessage('toast', t('events.attendeeRemoved'));
            refreshEvents();
        } catch (error) {
            return popupMessage('error', tServer(error.response?.data?.message) || t('events.unableToRemoveAttendee'));
        }
    }
    return openEventAttendees(event);
}

async function openEventAttendees(event) {
    let attendees;
    try {
        attendees = await eventAttendees(event.id);
    } catch (error) {
        return popupMessage('error', tServer(error.response?.data?.message) || t('events.unableToLoadAttendees'));
    }
    const content = buildAttendeesContent(attendees);
    content.addEventListener('click', (clickEvent) => {
        const button = clickEvent.target.closest('[data-attendee-id]');
        const attendee = button && attendees.find((item) => item.id === button.dataset.attendeeId);
        if (attendee) removeEventAttendee(event, attendee);
    });
    const result = await Swal.fire({
        titleText: `${event.title} · ${t('client.attendees')}`,
        html: content,
        width: 760,
        showConfirmButton: attendees.length > 0,
        confirmButtonText: t('events.exportCsv'),
        showCancelButton: true,
        cancelButtonText: t('client.close'),
    });
    if (result.isConfirmed) downloadAttendeesCsv(event, attendees);
}

async function refreshEvents() {
    document.getElementById('events-loading').hidden = false;
    try {
        managedEvents = sortEvents(await eventList());
        renderEvents();
    } catch (error) {
        popupMessage('error', tServer(error.response?.data?.message) || t('events.unableToLoadEvents'));
    } finally {
        document.getElementById('events-loading').hidden = true;
    }
}

window.loadEvents = async function () {
    if (!eventsLoaded) {
        initEventFlatpickr();
        eventQuestions = createQuestionsEditor(document.getElementById('event-questions'));
        resetEventForm({ clearDraft: false });
        applyEventPlanAccess(await hasPaidPlanAccess());
        if (eventsCanManage && !bookingProfile) {
            await loadHostEventTheme();
            setEventTheme(hostEventTheme);
            captureEventFormSnapshot();
        }
        eventsLoaded = true;
    }
    await refreshEvents();
    if (!eventDraftRestored) {
        restoreEventDraftIfAvailable();
        eventDraftRestored = true;
    }
};

window.showManagedEvent = async function (eventId) {
    await window.loadEvents();
    const item = document.querySelector(`#events-list [data-event-id="${eventId}"]`);
    if (!item) return;
    item.scrollIntoView({ block: 'center' });
    flashRow(item, 'var(--accent-bg-light)');
};

document.getElementById('event-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!requirePaidPlan('events')) return;
    const id = document.getElementById('event-id').value;
    const button = document.getElementById('event-save');
    const data = {
        title: document.getElementById('event-name').value,
        description: document.getElementById('event-description').value,
        imageUrl: document.getElementById('event-image-url').value,
        date: document.getElementById('event-date').value,
        time: document.getElementById('event-time').value,
        timezone: document.getElementById('event-timezone').value,
        duration: Number(document.getElementById('event-duration').value),
        roomType: document.getElementById('event-room-type').value,
        theme: document.querySelector('input[name="event-theme"]:checked')?.value,
        published: document.getElementById('event-published').checked,
        registrationEnabled: document.getElementById('event-registration').checked,
        capacity: document.getElementById('event-capacity').value,
    };
    // Hidden questions are left as they are.
    if (data.registrationEnabled) data.questions = eventQuestions.get();
    const buttonHtml = button.innerHTML;
    button.disabled = true;
    button.innerHTML = `<i class="uil uil-spinner-alt booking-spin"></i> ${t('manage.saving')}`;
    try {
        id ? await eventUpdate(id, data) : await eventCreate(data);
        popupMessage('toast', id ? t('events.eventUpdated') : t('events.eventCreated'));
        const roomId = id && findLinkedRoomId('event', id);
        if (roomId) refreshRoomRow(roomId);
        resetEventForm();
        await refreshEvents();
    } catch (error) {
        button.innerHTML = buttonHtml;
        if (handlePaidPlanError(error, 'events')) return;
        const message = error.response?.data?.message;
        if (!eventQuestions.showError(message)) {
            popupMessage('error', tServer(message) || t('events.unableToSaveEvent'));
        }
    } finally {
        button.disabled = false;
    }
});

document.getElementById('events-list').addEventListener('click', async (clickEvent) => {
    const button = clickEvent.target.closest('button[data-action]');
    if (!button) return;
    const event = managedEvents.find((item) => item.id === button.closest('[data-event-id]').dataset.eventId);
    if (!event) return;
    if (button.dataset.action === 'edit') return editEvent(event);
    if (button.dataset.action === 'open') return window.open(eventPublicUrl(event), '_blank', 'noopener');
    if (button.dataset.action === 'attendees') return openEventAttendees(event);
    if (button.dataset.action === 'join') return window.open(event.roomUrl, '_blank', 'noopener');
    if (button.dataset.action === 'share') {
        return shareLink(eventPublicUrl(event), t('common.eventLinkCopied'), event.title);
    }
    if (!requirePaidPlan('events')) return;
    if (button.dataset.action === 'publish') return publishEvent(event, button);
    const result = await Swal.fire({
        position: 'top',
        title: t('events.deleteEvent2'),
        text: t('events.thePublicPageAndLinkedMeeting'),
        icon: 'warning',
        showCancelButton: true,
        focusCancel: true,
        customClass: { confirmButton: 'swal-action-danger' },
        confirmButtonText: t('events.deleteEvent'),
        cancelButtonText: t('events.keepEvent'),
    });
    if (!result.isConfirmed) return;
    button.disabled = true;
    try {
        await eventDelete(event.id);
    } catch (error) {
        button.disabled = false;
        if (handlePaidPlanError(error, 'events')) return;
        return popupMessage('error', tServer(error.response?.data?.message) || t('events.unableToDeleteEvent'));
    }
    removeLinkedRoomRow('event', event.id);
    if (document.getElementById('event-id').value === event.id) resetEventForm();
    await refreshEvents();
});

document.getElementById('event-new').addEventListener('click', () => {
    if (!requirePaidPlan('events')) return;
    resetEventForm();
    document.getElementById('event-name').focus();
});
document.getElementById('event-cancel').addEventListener('click', resetEventForm);
document.getElementById('event-form').addEventListener('input', queueEventDraftSave);
document.getElementById('event-form').addEventListener('change', queueEventDraftSave);
document.getElementById('event-published').addEventListener('change', () => {
    updateRegistrationFields();
    queueEventDraftSave();
});
document.getElementById('event-registration').addEventListener('change', () => {
    updateRegistrationFields();
    queueEventDraftSave();
});
document.getElementById('event-refresh').addEventListener('click', refreshEvents);
window.addEventListener('beforeunload', saveEventDraftNow);
