'use strict';

let managedEvents = [];
let eventsLoaded = false;
let eventsCanManage = true;
let hostEventTheme = 'light';

async function resolveEventPlanAccess() {
    const saasEnabled = !!(config && config.SAAS && config.SAAS.enabled);
    if (!saasEnabled || user.role === 'admin') return true;
    try {
        const billing = await getBilling();
        return !!billing?.active;
    } catch (_) {
        return false;
    }
}

function applyEventPlanAccess(canManage) {
    eventsCanManage = canManage;
    document.getElementById('events-premium-notice').hidden = canManage;
    document.getElementById('event-form').classList.toggle('is-locked', !canManage);
    document
        .querySelectorAll('#event-form input, #event-form textarea, #event-form select, #event-form button')
        .forEach((control) => {
            control.disabled = !canManage;
        });
}

function requireEventPlan() {
    if (eventsCanManage) return true;
    requirePaidPlan(t('events.creatingAndManagingShareableEventsRequires'));
    return false;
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

function resetEventForm() {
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

function editEvent(event) {
    if (!requireEventPlan()) return;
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
    document.getElementById('event-form-title').textContent = t('events.editEvent');
    document.getElementById('event-save').innerHTML = `<i class="uil uil-check"></i> ${t('events.saveChanges')}`;
    document.getElementById('event-cancel').hidden = false;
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
                ? `<button type="button" data-action="share" data-tippy-content="${t('events.copyPublicLink')}" aria-label="${t('events.copyPublicLink')}"><i class="uil uil-link"></i></button>
                    <button type="button" data-action="open" data-tippy-content="${t('events.openPublicPage')}" aria-label="${t('events.openPublicPage')}"><i class="uil uil-external-link-alt"></i></button>`
                : '';
            return `<article class="event-item ${ended ? 'is-ended' : ''}" data-event-id="${escapeHtml(event.id)}">
                <div class="event-item-top"><span class="event-service">${escapeHtml(event.roomType)}</span><span class="event-item-badges">${ended ? `<span class="event-status is-draft">${t('events.ended')}</span>` : ''}<span class="event-status ${event.published ? '' : 'is-draft'}">${event.published ? t('events.public') : t('events.draft')}</span></span></div>
                <h3>${escapeHtml(event.title)}</h3>
                <p><i class="uil uil-calendar-alt"></i> ${escapeHtml(when)} · ${t('common.minutesAbbr', { value: event.duration })}</p>
                <div class="event-item-actions">
                    <button type="button" class="action-icon action-primary" data-action="join" data-tippy-content="${t('common.joinMeeting')}" aria-label="${t('common.joinMeeting')}"><i class="uil uil-video"></i><span class="action-label">${t('common.join')}</span></button>
                    ${publicActions}
                    <button type="button" data-action="edit" data-tippy-content="${t('events.editEvent')}" aria-label="${t('events.editEvent')}"><i class="uil uil-pen"></i></button>
                    <button type="button" class="action-icon danger" data-action="delete" data-tippy-content="${t('events.deleteEvent')}" aria-label="${t('events.deleteEvent')}"><i class="uil uil-trash-alt"></i></button>
                </div>
            </article>`;
        })
        .join('');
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
        resetEventForm();
        applyEventPlanAccess(await resolveEventPlanAccess());
        if (eventsCanManage && !bookingProfile) {
            await loadHostEventTheme();
            setEventTheme(hostEventTheme);
        }
        eventsLoaded = true;
    }
    await refreshEvents();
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
    if (!requireEventPlan()) return;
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
    };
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
        popupMessage('error', tServer(error.response?.data?.message) || t('events.unableToSaveEvent'));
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
    if (button.dataset.action === 'join') return window.open(event.roomUrl, '_blank', 'noopener');
    if (button.dataset.action === 'share') {
        await navigator.clipboard.writeText(eventPublicUrl(event));
        return popupMessage('toast', t('common.eventLinkCopied'));
    }
    if (!requireEventPlan()) return;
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
        return popupMessage('error', tServer(error.response?.data?.message) || t('events.unableToDeleteEvent'));
    }
    removeLinkedRoomRow('event', event.id);
    if (document.getElementById('event-id').value === event.id) resetEventForm();
    await refreshEvents();
});

document.getElementById('event-new').addEventListener('click', () => {
    if (!requireEventPlan()) return;
    resetEventForm();
    document.getElementById('event-name').focus();
});
document.getElementById('event-cancel').addEventListener('click', resetEventForm);
document.getElementById('event-refresh').addEventListener('click', refreshEvents);
document.getElementById('events-view-plans').addEventListener('click', () => openURL('/pricing'));
