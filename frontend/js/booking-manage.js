'use strict';

const bookingDays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
let bookingProfile = null;
let bookingProfileLoaded = false;
let bookingCanPublish = true;
let bookingEventTypes = [];

async function resolveBookingPlanAccess() {
    const saasEnabled = !!(config && config.SAAS && config.SAAS.enabled);
    if (!saasEnabled || user.role === 'admin') return true;
    try {
        const billing = await getBilling();
        return !!billing?.active;
    } catch (_) {
        return false;
    }
}

function applyBookingPlanAccess(canPublish) {
    bookingCanPublish = canPublish;
    const enabled = document.getElementById('booking-enabled');
    const notice = document.getElementById('booking-premium-notice');
    enabled.disabled = !canPublish;
    notice.hidden = canPublish;
    document.querySelector('.availability-publish').classList.toggle('is-locked', !canPublish);
}

const eventTypeOptions = {
    roomType: Object.entries(ROOM_TYPE_LABELS).map(([value, label]) => [value, `${value} - ${label}`]),
    durationMinutes: [15, 20, 30, 45, 60, 90, 120].map((value) => [value, formatMinutes(value)]),
    bufferBeforeMinutes: [0, 5, 10, 15, 30].map((value) => [value, value ? `${value} minutes` : 'None']),
    bufferAfterMinutes: [0, 5, 10, 15, 30].map((value) => [value, value ? `${value} minutes` : 'None']),
    minimumNoticeMinutes: [0, 60, 240, 720, 1440, 2880].map((value) => [value, value ? formatMinutes(value) : 'None']),
    bookingWindowDays: [14, 30, 60, 90, 180].map((value) => [value, `${value} days`]),
};
const eventTypeLabels = {
    roomType: 'Service',
    durationMinutes: 'Duration',
    bufferBeforeMinutes: 'Buffer before',
    bufferAfterMinutes: 'Buffer after',
    minimumNoticeMinutes: 'Minimum notice',
    bookingWindowDays: 'Booking window',
};
const eventTypeDefaults = {
    title: '',
    slug: '',
    description: '',
    roomType: 'P2P',
    durationMinutes: 30,
    bufferBeforeMinutes: 0,
    bufferAfterMinutes: 0,
    minimumNoticeMinutes: 240,
    bookingWindowDays: 60,
    reminderOffsets: [1440, 60],
};
const reminderChoices = [
    ['1440,60', '24 hours and 1 hour before'],
    ['1440', '24 hours before'],
    ['60', '1 hour before'],
    ['', 'No reminders'],
];

function reminderLabel(offsets) {
    const key = (offsets || []).join(',');
    const choice = reminderChoices.find(([value]) => value === key);
    if (choice) return choice[1];
    return offsets.map((minutes) => formatMinutes(minutes)).join(' and ') + ' before';
}

function formatMinutes(minutes) {
    if (minutes % 1440 === 0) return `${minutes / 1440} day${minutes === 1440 ? '' : 's'}`;
    if (minutes % 60 === 0) return `${minutes / 60} hour${minutes === 60 ? '' : 's'}`;
    if (minutes > 60) return `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
    return `${minutes} minutes`;
}

function renderBookingTimezones(selected) {
    const select = document.getElementById('booking-timezone');
    let zones = [];
    try {
        zones = Intl.supportedValuesOf('timeZone');
    } catch (_) {
        zones = ['UTC', 'America/New_York', 'Europe/London', 'Europe/Rome', 'Asia/Tokyo'];
    }
    if (!zones.includes('UTC')) zones.unshift('UTC');
    select.innerHTML = zones.map((zone) => `<option value="${zone}">${zone.replaceAll('_', ' ')}</option>`).join('');
    select.value = selected;
}

function renderWeeklyHours(hours) {
    const values = new Map((hours || []).map((day) => [Number(day.dayOfWeek), day.intervals?.[0]]));
    document.getElementById('booking-weekly-hours').innerHTML = bookingDays
        .map((name, dayOfWeek) => {
            const interval = values.get(dayOfWeek);
            return `<div class="weekly-row ${interval ? '' : 'is-unavailable'}" data-day="${dayOfWeek}">
                <label class="weekly-day"><input type="checkbox" ${interval ? 'checked' : ''} /><span>${name}</span></label>
                <div class="weekly-times" ${interval ? '' : 'hidden'}>
                    <input type="time" value="${interval?.start || '09:00'}" aria-label="${name} start" />
                    <span>to</span>
                    <input type="time" value="${interval?.end || '17:00'}" aria-label="${name} end" />
                </div>
                <span class="weekly-unavailable" ${interval ? 'hidden' : ''}>Unavailable</span>
            </div>`;
        })
        .join('');

    document.querySelectorAll('.weekly-day input').forEach((checkbox) => {
        checkbox.addEventListener('change', () => {
            const row = checkbox.closest('.weekly-row');
            row.classList.toggle('is-unavailable', !checkbox.checked);
            row.querySelector('.weekly-times').hidden = !checkbox.checked;
            row.querySelector('.weekly-unavailable').hidden = checkbox.checked;
        });
    });
}

function publicBookingUrl() {
    return `${window.location.origin}/book/${encodeURIComponent(document.getElementById('booking-slug').value.trim())}`;
}

function canPublishBookingPage() {
    if (bookingCanPublish) return true;
    requirePaidPlan('Publishing a public booking page requires a paid plan.');
    return false;
}

function selectedBookingTheme() {
    return document.querySelector('input[name="booking-theme"]:checked')?.value || 'light';
}

function isBookingPageLive() {
    const slug = document.getElementById('booking-slug').value.trim();
    return (
        document.getElementById('booking-enabled').checked &&
        !!bookingProfile?.enabled &&
        slug === bookingProfile.slug &&
        selectedBookingTheme() === (bookingProfile.theme || 'light')
    );
}

function collectBookingProfile() {
    return {
        enabled: document.getElementById('booking-enabled').checked,
        displayName: document.getElementById('booking-display-name').value,
        photoUrl: document.getElementById('booking-photo-url').value.trim(),
        slug: document.getElementById('booking-slug').value,
        theme: selectedBookingTheme(),
        timezone: document.getElementById('booking-timezone').value,
        weeklyHours: collectWeeklyHours(),
    };
}

// Offers to turn on bookings and save, so Preview and Share can continue. Resolves to true once the page is live.
async function confirmPublishBookingPage({ openPage = false } = {}) {
    if (!document.getElementById('availability-form').reportValidity()) return false;
    const data = { ...collectBookingProfile(), enabled: true };
    if (!data.weeklyHours.length) {
        popupMessage('warning', 'Select at least one available day');
        return false;
    }
    const turnOn = !document.getElementById('booking-enabled').checked;
    const action = openPage ? 'preview' : 'share';
    let pageTab = null;
    const result = await Swal.fire({
        position: 'top',
        icon: 'question',
        title: turnOn ? 'Turn on bookings?' : 'Save changes?',
        text: turnOn
            ? 'Accept bookings is off, so your page is not public yet. Turn it on to continue. Any unsaved availability changes will be saved too.'
            : 'Your page needs your latest changes. Save them to continue.',
        showCancelButton: true,
        reverseButtons: true,
        confirmButtonText: `<i class="uil uil-check"></i> ${turnOn ? 'Turn on' : 'Save'} and ${action}`,
        cancelButtonText: 'Not now',
        showLoaderOnConfirm: true,
        backdrop: true,
        allowOutsideClick: () => !Swal.isLoading(),
        allowEscapeKey: () => !Swal.isLoading(),
        showClass: { popup: 'animate__animated animate__fadeInDown' },
        hideClass: { popup: 'animate__animated animate__fadeOutUp' },
        preConfirm: async () => {
            // Open the tab during the click: browsers may block it once the save request has finished.
            if (openPage) pageTab = window.open('', '_blank');
            try {
                return await bookingUpdateProfile(data);
            } catch (error) {
                pageTab?.close();
                Swal.showValidationMessage(
                    escapeHtml(error.response?.data?.message || 'Unable to turn on your booking page')
                );
                return false;
            }
        },
    });
    if (!result.isConfirmed) return false;
    populateBookingProfile(result.value);
    if (openPage) {
        if (pageTab) pageTab.location.replace(publicBookingUrl());
        popupMessage(
            'toast',
            pageTab ? 'Your booking page is live' : 'Your booking page is live. Click Preview page to open it.'
        );
    }
    return true;
}

async function openBookingShareDialog(bookingUrl) {
    const content = document.createElement('div');
    content.className = 'booking-share-dialog';
    content.innerHTML = `<canvas class="booking-share-qr" aria-label="Booking page QR code"></canvas>
        <p>Scan the QR code or copy the public booking link.</p>
        <div class="booking-share-url"><i class="uil uil-link"></i><span></span></div>`;
    content.querySelector('.booking-share-url span').textContent = bookingUrl;

    const result = await Swal.fire({
        position: 'top',
        title: 'Share booking page',
        html: content,
        width: 440,
        showCancelButton: true,
        confirmButtonText: '<i class="uil uil-copy"></i> Copy URL',
        reverseButtons: true,
        cancelButtonText: 'Cancel',
        showClass: { popup: 'animate__animated animate__fadeInDown' },
        hideClass: { popup: 'animate__animated animate__fadeOutUp' },
        didOpen: () => {
            new QRious({
                element: content.querySelector('.booking-share-qr'),
                value: bookingUrl,
                size: 256,
            });
        },
    });

    if (!result.isConfirmed) return;
    await navigator.clipboard.writeText(bookingUrl);
    popupMessage('toast', 'Booking link copied');
}

function populateBookingProfile(profile) {
    bookingProfile = profile;
    document.getElementById('booking-enabled').checked = profile.enabled;
    document.getElementById('booking-display-name').value = profile.displayName || '';
    document.getElementById('booking-photo-url').value = profile.photoUrl || '';
    renderBookingPhotoPreview();
    document.getElementById('booking-url-prefix').textContent = `${window.location.origin}/book/`;
    document.getElementById('booking-slug').value = profile.slug || '';
    const theme = document.querySelector(`input[name="booking-theme"][value="${profile.theme || 'light'}"]`);
    if (theme) theme.checked = true;
    renderBookingTimezones(profile.timezone);
    renderWeeklyHours(profile.weeklyHours);
    renderEventTypes();
}

function collectWeeklyHours() {
    return [...document.querySelectorAll('.weekly-row')]
        .filter((row) => row.querySelector('input[type="checkbox"]').checked)
        .map((row) => {
            const times = row.querySelectorAll('input[type="time"]');
            return {
                dayOfWeek: Number(row.dataset.day),
                intervals: [{ start: times[0].value, end: times[1].value }],
            };
        });
}

function renderBookingList(bookings) {
    const list = document.getElementById('booking-list');
    const upcoming = bookings.filter(
        (booking) => booking.status === 'confirmed' && new Date(booking.endAt) > new Date()
    );
    if (!upcoming.length) {
        list.innerHTML =
            '<div class="booking-empty"><i class="uil uil-calendar-slash"></i><strong>No upcoming bookings</strong><span>Confirmed guest meetings will appear here.</span></div>';
        return;
    }
    list.innerHTML = upcoming
        .slice(0, 20)
        .map((booking) => {
            const date = new Intl.DateTimeFormat(undefined, {
                month: 'short',
                day: 'numeric',
                weekday: 'short',
            }).format(new Date(booking.startAt));
            const time = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(
                new Date(booking.startAt)
            );
            const initials = booking.guestName
                .split(/\s+/)
                .slice(0, 2)
                .map((part) => part[0])
                .join('')
                .toUpperCase();
            const safeName = document.createElement('span');
            safeName.textContent = booking.guestName;
            const safeEmail = document.createElement('span');
            safeEmail.textContent = booking.guestEmail;
            const safeInitials = document.createElement('span');
            safeInitials.textContent = initials;
            const bookingId = escapeHtml(String(booking._id));
            const joinButton = booking.roomUrl
                ? `<button type="button" class="booking-action booking-join" data-room-url="${escapeHtml(booking.roomUrl)}"><i class="uil uil-video"></i> Join</button>`
                : '';
            return `<article class="booking-item"><div class="booking-date"><strong>${date}</strong><span>${time}</span></div><div class="booking-guest"><span class="booking-avatar">${safeInitials.innerHTML}</span><div><strong>${safeName.innerHTML}</strong><span>${safeEmail.innerHTML}</span>${booking.eventTypeTitle ? `<span class="booking-type">${escapeHtml(booking.eventTypeTitle)}</span>` : ''}</div></div><div class="booking-item-footer"><span class="booking-confirmed">${booking.rescheduleCount ? 'Rescheduled' : 'Confirmed'}</span><div class="booking-actions">${joinButton}<button type="button" class="booking-action booking-delete" data-booking-id="${bookingId}"><i class="uil uil-trash-alt"></i> Delete</button></div></div></article>`;
        })
        .join('');
}

const calendarIcons = { google: 'uil-google', microsoft: 'uil-microsoft' };
const calendarRedirectMessages = {
    denied: 'Calendar access was not granted',
    expired: 'The calendar connection request expired. Please try again.',
    failed: 'Unable to connect the calendar. Please try again.',
};

function renderCalendarConnections(connections) {
    const available = connections.filter((connection) => connection.available || connection.connected);
    document.getElementById('booking-calendars-section').hidden = !available.length;
    document.getElementById('booking-calendars').innerHTML = available
        .map((connection) => {
            const provider = escapeHtml(connection.provider);
            const label = escapeHtml(connection.label);
            const account = connection.connected
                ? escapeHtml(connection.accountEmail || 'Connected')
                : connection.available
                  ? 'Not connected'
                  : 'Not configured on this server';
            const connectButton = (text) =>
                `<button type="button" class="availability-secondary calendar-connect" ${connection.available ? '' : 'disabled'}><i class="uil uil-link-add"></i> ${text}</button>`;
            const disconnectButton = `<button type="button" class="availability-secondary calendar-disconnect"><i class="uil uil-link-broken"></i> Disconnect</button>`;
            const hasError = connection.connected && connection.status === 'error';
            const action = connection.connected
                ? `${hasError ? connectButton('Reconnect') : ''}${disconnectButton}`
                : connectButton('Connect');
            const options = connection.connected
                ? `<div class="calendar-connection-options">
                    <label><input type="checkbox" data-setting="checkConflicts" ${connection.checkConflicts ? 'checked' : ''} /><span>Check for conflicts</span></label>
                    <label><input type="checkbox" data-setting="addBookings" ${connection.addBookings ? 'checked' : ''} /><span>Add new bookings to this calendar</span></label>
                </div>`
                : '';
            const error = hasError
                ? `<p class="calendar-connection-error"><i class="uil uil-exclamation-triangle"></i> ${escapeHtml(connection.lastError || 'Calendar sync failed')}</p>`
                : '';
            return `<article class="calendar-connection ${connection.connected ? 'is-connected' : ''}" data-provider="${provider}">
                <div class="calendar-connection-head">
                    <i class="uil ${calendarIcons[connection.provider] || 'uil-calendar-alt'}"></i>
                    <div><strong>${label}</strong><span>${account}</span></div>
                    ${action}
                </div>${options}${error}
            </article>`;
        })
        .join('');
}

async function loadCalendarConnections() {
    try {
        renderCalendarConnections(await bookingCalendarList());
    } catch (error) {
        console.error('[API] - BOOKING CALENDARS ERROR', error);
    }
}

// Shows the result of the OAuth round-trip (/client?calendar=connected|error&provider=...) on the Availability page.
window.handleCalendarRedirect = function () {
    const params = new URLSearchParams(window.location.search);
    const outcome = params.get('calendar');
    if (!outcome) return;
    window.history.replaceState({}, document.title, window.location.pathname);
    navAvailability.click();
    const label = params.get('provider') === 'microsoft' ? 'Outlook Calendar' : 'Google Calendar';
    if (outcome === 'connected') return popupMessage('toast', `${label} connected`);
    popupMessage('warning', calendarRedirectMessages[params.get('reason')] || calendarRedirectMessages.failed);
};

async function loadManagedBookings() {
    try {
        renderBookingList(await bookingList());
    } catch (error) {
        console.error('[API] - BOOKING LIST ERROR', error);
    }
}

window.loadBookingAvailability = async function () {
    if (bookingProfileLoaded) return loadManagedBookings();
    document.getElementById('availability-loading').hidden = false;
    try {
        const profile = await bookingGetProfile();
        bookingEventTypes = await eventTypeList();
        populateBookingProfile(profile);
        applyBookingPlanAccess(await resolveBookingPlanAccess());
        bookingProfileLoaded = true;
        document.getElementById('availability-content').hidden = false;
        await Promise.all([loadManagedBookings(), loadCalendarConnections()]);
    } catch (error) {
        popupMessage('error', error.response?.data?.message || 'Unable to load booking availability');
    } finally {
        document.getElementById('availability-loading').hidden = true;
    }
};

window.showManagedBooking = async function (bookingId) {
    await window.loadBookingAvailability();
    const item = document
        .querySelector(`#booking-list .booking-delete[data-booking-id="${bookingId}"]`)
        ?.closest('.booking-item');
    if (!item) return;
    item.scrollIntoView({ block: 'center' });
    flashRow(item, 'var(--accent-bg-light)');
};

document.getElementById('availability-form').addEventListener('submit', async () => {
    if (!bookingCanPublish) {
        requirePaidPlan('Public booking, automatic room creation, and email calendar invitations require a paid plan.');
        return;
    }
    const saveButton = document.getElementById('booking-save');
    const data = collectBookingProfile();
    if (!data.weeklyHours.length) return popupMessage('warning', 'Select at least one available day');
    saveButton.disabled = true;
    saveButton.innerHTML = '<i class="uil uil-spinner-alt booking-spin"></i> Saving';
    try {
        populateBookingProfile(await bookingUpdateProfile(data));
        popupMessage('toast', 'Availability saved');
    } catch (error) {
        popupMessage('error', error.response?.data?.message || 'Unable to save availability');
    } finally {
        saveButton.disabled = false;
        saveButton.innerHTML = '<i class="uil uil-check"></i> Save availability';
    }
});

document.getElementById('booking-preview').addEventListener('click', () => {
    if (!canPublishBookingPage()) return;
    if (!isBookingPageLive()) return confirmPublishBookingPage({ openPage: true });
    window.open(publicBookingUrl(), '_blank');
});
const bookingShareButton = document.getElementById('booking-share');
bookingShareButton.addEventListener('click', async () => {
    if (!canPublishBookingPage()) return;
    const wasLive = isBookingPageLive();
    if (!wasLive && !(await confirmPublishBookingPage())) return;
    try {
        // The native share sheet needs a fresh click, so right after publishing use the dialog instead.
        if (wasLive && isMobile && typeof navigator.share === 'function') {
            await navigator.share({
                title: bookingProfile.title || 'Book a meeting',
                text: `Book a meeting with ${bookingProfile.displayName}`,
                url: publicBookingUrl(),
            });
        } else {
            await openBookingShareDialog(publicBookingUrl());
        }
    } catch (error) {
        if (error.name !== 'AbortError') {
            console.error('[Web Share] - BOOKING PAGE ERROR', error);
            popupMessage('error', 'Unable to share the booking page');
        }
    }
});
document.getElementById('booking-view-plans').addEventListener('click', () => openURL('/pricing'));
document.getElementById('booking-refresh').addEventListener('click', loadManagedBookings);
function confirmBookingCancellation() {
    return Swal.fire({
        position: 'top',
        icon: 'warning',
        title: 'Cancel and delete booking',
        text: 'Attendees will receive a cancellation notification.',
        input: 'textarea',
        inputLabel: 'Reason for cancellation (optional)',
        inputPlaceholder: 'Briefly explain why the meeting is being canceled...',
        inputAttributes: { maxlength: '500', 'aria-label': 'Cancellation reason' },
        showCancelButton: true,
        focusCancel: true,
        customClass: { confirmButton: 'swal-action-danger' },
        confirmButtonText: '<i class="uil uil-trash-alt"></i> Cancel booking',
        cancelButtonText: 'Keep booking',
        reverseButtons: true,
        showClass: { popup: 'animate__animated animate__fadeInDown' },
        hideClass: { popup: 'animate__animated animate__fadeOutUp' },
    });
}

document.getElementById('booking-list').addEventListener('click', async (event) => {
    const joinButton = event.target.closest('.booking-join');
    if (joinButton) {
        window.open(joinButton.dataset.roomUrl, '_blank', 'noopener');
        return;
    }

    const deleteButton = event.target.closest('.booking-delete');
    if (!deleteButton) return;
    const result = await confirmBookingCancellation();
    if (!result.isConfirmed) return;
    deleteButton.disabled = true;
    try {
        await bookingDelete(deleteButton.dataset.bookingId, result.value.trim());
        removeLinkedRoomRow('booking', deleteButton.dataset.bookingId);
        await loadManagedBookings();
        popupMessage('toast', 'Booking deleted');
    } catch (error) {
        deleteButton.disabled = false;
        popupMessage('error', error.response?.data?.message || 'Unable to delete booking');
    }
});

document.getElementById('booking-calendars').addEventListener('click', async (event) => {
    const button = event.target.closest('.calendar-connect, .calendar-disconnect');
    if (!button) return;
    const card = button.closest('.calendar-connection');
    const provider = card.dataset.provider;
    const label = card.querySelector('strong').textContent;

    if (button.classList.contains('calendar-connect')) {
        if (!bookingCanPublish) {
            requirePaidPlan('Calendar sync requires a paid plan.');
            return;
        }
        button.disabled = true;
        try {
            const { url } = await bookingCalendarConnect(provider);
            window.location.assign(url);
        } catch (error) {
            button.disabled = false;
            popupMessage('error', error.response?.data?.message || 'Unable to connect the calendar');
        }
        return;
    }

    const result = await Swal.fire({
        position: 'top',
        icon: 'warning',
        title: `Disconnect ${label}?`,
        text: 'Busy times will no longer be checked and new bookings will not be added. Existing calendar events are kept.',
        showCancelButton: true,
        focusCancel: true,
        customClass: { confirmButton: 'swal-action-danger' },
        confirmButtonText: '<i class="uil uil-link-broken"></i> Disconnect',
        cancelButtonText: 'Cancel',
        reverseButtons: true,
        showClass: { popup: 'animate__animated animate__fadeInDown' },
        hideClass: { popup: 'animate__animated animate__fadeOutUp' },
    });
    if (!result.isConfirmed) return;
    button.disabled = true;
    try {
        await bookingCalendarDisconnect(provider);
        await loadCalendarConnections();
        popupMessage('toast', `${label} disconnected`);
    } catch (error) {
        button.disabled = false;
        popupMessage('error', error.response?.data?.message || 'Unable to disconnect the calendar');
    }
});
document.getElementById('booking-calendars').addEventListener('change', async (event) => {
    const checkbox = event.target.closest('input[data-setting]');
    if (!checkbox) return;
    const provider = checkbox.closest('.calendar-connection').dataset.provider;
    checkbox.disabled = true;
    try {
        await bookingCalendarUpdate(provider, { [checkbox.dataset.setting]: checkbox.checked });
        popupMessage('toast', 'Calendar sync updated');
    } catch (error) {
        checkbox.checked = !checkbox.checked;
        popupMessage('error', error.response?.data?.message || 'Unable to update calendar sync');
    } finally {
        checkbox.disabled = false;
    }
});

function eventTypeUrl(type) {
    const slug = bookingProfile?.slug || document.getElementById('booking-slug').value.trim();
    return `${window.location.origin}/book/${encodeURIComponent(slug)}/${encodeURIComponent(type.slug)}`;
}

function renderEventTypes() {
    const list = document.getElementById('event-type-list');
    const enabledCount = bookingEventTypes.filter((type) => type.enabled).length;
    list.innerHTML = bookingEventTypes
        .map((type) => {
            // The only active type cannot be turned off or deleted: the booking page needs one.
            const locked = type.enabled && enabledCount === 1;
            const lockedHint = 'Your only active meeting type. Use Accept bookings at the top to pause your page.';
            const facts = [formatMinutes(type.durationMinutes), type.roomType];
            const offsets = Array.isArray(type.reminderOffsets) ? type.reminderOffsets : [1440, 60];
            facts.push(offsets.length ? `reminders ${offsets.map(shortLead).join(' + ')}` : 'no reminders');
            if (type.bufferAfterMinutes) facts.push(`${type.bufferAfterMinutes} min buffer`);
            return `<article class="event-type-card ${type.enabled ? '' : 'is-off'}" data-id="${escapeHtml(String(type._id))}">
                <div class="event-type-main">
                    <strong>${escapeHtml(type.title)}</strong>
                    <span>${escapeHtml(facts.join(' · '))}</span>
                    <code>/${escapeHtml(bookingProfile?.slug || '')}/${escapeHtml(type.slug)}</code>
                </div>
                <div class="event-type-actions">
                    <label class="availability-publish event-type-toggle ${locked ? 'is-locked' : ''}" title="${locked ? lockedHint : 'Accept bookings for this type'}">
                        <input type="checkbox" data-action="toggle" ${type.enabled ? 'checked' : ''} ${locked ? 'disabled' : ''} aria-label="Turn ${escapeHtml(type.title)} on or off" />
                        <span class="availability-switch" aria-hidden="true"></span>
                    </label>
                    <button type="button" class="booking-action" data-action="copy" aria-label="Copy link"><i class="uil uil-copy"></i></button>
                    <button type="button" class="booking-action" data-action="edit"><i class="uil uil-pen"></i> Edit</button>
                    ${locked ? '' : `<button type="button" class="booking-action booking-delete" data-action="delete" aria-label="Delete ${escapeHtml(type.title)}"><i class="uil uil-trash-alt"></i></button>`}
                </div>
            </article>`;
        })
        .join('');
}

function eventTypeSelect(field, value) {
    const options = [...eventTypeOptions[field]];
    if (!options.some(([optionValue]) => String(optionValue) === String(value))) {
        options.push([value, field === 'bookingWindowDays' ? `${value} days` : formatMinutes(Number(value))]);
    }
    return `<label>${eventTypeLabels[field]}<select id="et-${field}">${options
        .map(
            ([optionValue, label]) =>
                `<option value="${optionValue}" ${String(optionValue) === String(value) ? 'selected' : ''}>${escapeHtml(label)}</option>`
        )
        .join('')}</select></label>`;
}

function shortLead(minutes) {
    if (minutes % 1440 === 0) return `${minutes / 1440 === 1 ? 24 : minutes / 60} h`;
    if (minutes % 60 === 0) return `${minutes / 60} h`;
    return `${minutes} min`;
}

function reminderSelect(offsets) {
    const key = (Array.isArray(offsets) ? offsets : [1440, 60]).join(',');
    const choices = reminderChoices.some(([value]) => value === key)
        ? reminderChoices
        : [[key, reminderLabel(offsets)], ...reminderChoices];
    return `<label class="full-width">Email reminders to you and the guest<select id="et-reminders">${choices
        .map(
            ([value, label]) =>
                `<option value="${value}" ${value === key ? 'selected' : ''}>${escapeHtml(label)}</option>`
        )
        .join('')}</select></label>`;
}

async function openEventTypeDialog(type) {
    const values = { ...eventTypeDefaults, ...(type || {}) };
    const result = await Swal.fire({
        position: 'top',
        title: type ? 'Edit meeting type' : 'New meeting type',
        width: 620,
        html: `<form class="event-type-form availability-grid two-columns" onsubmit="return false;">
            <label class="full-width">Title<input id="et-title" type="text" maxlength="120" placeholder="e.g. 15-min intro call" value="${escapeHtml(values.title)}" /></label>
            <label class="full-width">Link<span class="availability-url-field"><span>/book/${escapeHtml(bookingProfile?.slug || '')}/</span><input id="et-slug" type="text" maxlength="50" placeholder="created from the title" value="${escapeHtml(values.slug)}" /></span></label>
            <label class="full-width">Description<textarea id="et-description" rows="2" maxlength="1000">${escapeHtml(values.description)}</textarea></label>
            ${Object.keys(eventTypeLabels)
                .map((field) => eventTypeSelect(field, values[field]))
                .join('')}
            ${reminderSelect(values.reminderOffsets)}
        </form>`,
        showCancelButton: true,
        reverseButtons: true,
        confirmButtonText: `<i class="uil uil-check"></i> ${type ? 'Save' : 'Create'}`,
        cancelButtonText: 'Cancel',
        showLoaderOnConfirm: true,
        didOpen: () => document.getElementById('et-title').focus(),
        preConfirm: async () => {
            const data = {
                title: document.getElementById('et-title').value.trim(),
                description: document.getElementById('et-description').value.trim(),
                roomType: document.getElementById('et-roomType').value,
            };
            const slug = document.getElementById('et-slug').value.trim().toLowerCase();
            if (slug || type) data.slug = slug;
            for (const field of Object.keys(eventTypeLabels).filter((name) => name !== 'roomType')) {
                data[field] = Number(document.getElementById(`et-${field}`).value);
            }
            const reminders = document.getElementById('et-reminders').value;
            data.reminderOffsets = reminders ? reminders.split(',').map(Number) : [];
            if (!data.title) {
                Swal.showValidationMessage('Enter a title');
                return false;
            }
            try {
                return type ? await eventTypeUpdate(type._id, data) : await eventTypeCreate(data);
            } catch (error) {
                Swal.showValidationMessage(error.response?.data?.message || 'Unable to save the meeting type');
                return false;
            }
        },
    });
    if (!result.isConfirmed) return;
    bookingEventTypes = await eventTypeList();
    renderEventTypes();
    popupMessage('toast', type ? 'Meeting type saved' : 'Meeting type created');
}

document.getElementById('event-type-add').addEventListener('click', () => {
    if (!bookingCanPublish) return requirePaidPlan('Meeting types require a paid plan.');
    openEventTypeDialog();
});

document.getElementById('event-type-list').addEventListener('click', async (event) => {
    const button = event.target.closest('button[data-action]');
    if (!button) return;
    const type = bookingEventTypes.find((item) => item._id === button.closest('.event-type-card').dataset.id);
    if (!type) return;
    const action = button.dataset.action;
    if (action === 'copy') {
        await navigator.clipboard.writeText(eventTypeUrl(type));
        return popupMessage('toast', 'Meeting link copied');
    }
    if (!bookingCanPublish) return requirePaidPlan('Meeting types require a paid plan.');
    if (action === 'edit') return openEventTypeDialog(type);
    const confirmed = await Swal.fire({
        position: 'top',
        icon: 'warning',
        title: `Delete "${type.title}"?`,
        text: 'Its link stops working. Existing bookings are kept and can still be canceled.',
        showCancelButton: true,
        focusCancel: true,
        reverseButtons: true,
        customClass: { confirmButton: 'swal-action-danger' },
        confirmButtonText: '<i class="uil uil-trash-alt"></i> Delete',
        cancelButtonText: 'Keep',
    });
    if (!confirmed.isConfirmed) return;
    try {
        await eventTypeDelete(type._id);
        bookingEventTypes = await eventTypeList();
        renderEventTypes();
        popupMessage('toast', 'Meeting type deleted');
    } catch (error) {
        popupMessage('warning', error.response?.data?.message || 'Unable to delete the meeting type');
    }
});

document.getElementById('event-type-list').addEventListener('change', async (event) => {
    const checkbox = event.target.closest('input[data-action="toggle"]');
    if (!checkbox) return;
    const type = bookingEventTypes.find((item) => item._id === checkbox.closest('.event-type-card').dataset.id);
    if (!bookingCanPublish) {
        checkbox.checked = !checkbox.checked;
        return requirePaidPlan('Meeting types require a paid plan.');
    }
    checkbox.disabled = true;
    try {
        const updated = await eventTypeUpdate(type._id, { enabled: checkbox.checked });
        Object.assign(type, updated);
        renderEventTypes();
        popupMessage('toast', updated.enabled ? 'Meeting type turned on' : 'Meeting type turned off');
    } catch (error) {
        checkbox.checked = !checkbox.checked;
        checkbox.disabled = false;
        popupMessage('warning', error.response?.data?.message || 'Unable to update the meeting type');
    }
});

// Live preview of the host photo; initials are shown when the link is empty or does not load.
function renderBookingPhotoPreview() {
    const preview = document.getElementById('booking-photo-preview');
    const url = document.getElementById('booking-photo-url').value.trim();
    const name = document.getElementById('booking-display-name').value.trim();
    const initials = name
        .split(/\s+/)
        .slice(0, 2)
        .map((part) => part[0] || '')
        .join('')
        .toUpperCase();
    preview.replaceChildren();
    preview.textContent = initials || '?';
    if (!/^https:\/\//i.test(url)) return;
    const image = new Image();
    image.alt = '';
    image.referrerPolicy = 'no-referrer';
    image.onload = () => preview.replaceChildren(image);
    image.src = url;
}

document.getElementById('booking-photo-url').addEventListener('input', renderBookingPhotoPreview);
document.getElementById('booking-display-name').addEventListener('input', renderBookingPhotoPreview);
