'use strict';

const bookingDays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
let bookingProfile = null;
let bookingProfileLoaded = false;
let bookingCanPublish = true;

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

function setBookingSelectValue(select, value, suffix) {
    const stringValue = String(value);
    if (![...select.options].some((option) => option.value === stringValue)) {
        select.add(new Option(`${stringValue}${suffix || ''}`, stringValue));
    }
    select.value = stringValue;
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

function canOpenPublicBookingPage() {
    if (!bookingCanPublish) {
        requirePaidPlan('Publishing a public booking page requires a paid plan.');
        return false;
    }
    const enabled = document.getElementById('booking-enabled').checked;
    const slug = document.getElementById('booking-slug').value.trim();
    if (!enabled) {
        popupMessage('warning', 'Enable Accept bookings and save availability before opening the public page');
        return false;
    }
    if (!bookingProfile?.enabled || slug !== bookingProfile.slug) {
        popupMessage('warning', 'Save your availability changes before opening the public page');
        return false;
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
    document.getElementById('booking-title').value = profile.title || '';
    document.getElementById('booking-description').value = profile.description || '';
    document.getElementById('booking-url-prefix').textContent = `${window.location.origin}/book/`;
    document.getElementById('booking-slug').value = profile.slug || '';
    renderBookingTimezones(profile.timezone);
    document.getElementById('booking-room-type').value = profile.roomType;
    setBookingSelectValue(document.getElementById('booking-duration'), profile.durationMinutes, ' minutes');
    setBookingSelectValue(document.getElementById('booking-buffer-before'), profile.bufferBeforeMinutes, ' minutes');
    setBookingSelectValue(document.getElementById('booking-buffer-after'), profile.bufferAfterMinutes, ' minutes');
    setBookingSelectValue(document.getElementById('booking-minimum-notice'), profile.minimumNoticeMinutes, ' minutes');
    setBookingSelectValue(document.getElementById('booking-window'), profile.bookingWindowDays, ' days');
    renderWeeklyHours(profile.weeklyHours);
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
            return `<article class="booking-item"><div class="booking-date"><strong>${date}</strong><span>${time}</span></div><div class="booking-guest"><span class="booking-avatar">${safeInitials.innerHTML}</span><div><strong>${safeName.innerHTML}</strong><span>${safeEmail.innerHTML}</span></div></div><div class="booking-item-footer"><span class="booking-confirmed">${booking.rescheduleCount ? 'Rescheduled' : 'Confirmed'}</span><div class="booking-actions">${joinButton}<button type="button" class="booking-action booking-delete" data-booking-id="${bookingId}"><i class="uil uil-trash-alt"></i> Delete</button></div></div></article>`;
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
        populateBookingProfile(await bookingGetProfile());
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

document.getElementById('availability-form').addEventListener('submit', async () => {
    if (!bookingCanPublish) {
        requirePaidPlan('Public booking, automatic room creation, and email calendar invitations require a paid plan.');
        return;
    }
    const saveButton = document.getElementById('booking-save');
    const weeklyHours = collectWeeklyHours();
    if (!weeklyHours.length) return popupMessage('warning', 'Select at least one available day');
    const data = {
        enabled: document.getElementById('booking-enabled').checked,
        displayName: document.getElementById('booking-display-name').value,
        title: document.getElementById('booking-title').value,
        description: document.getElementById('booking-description').value,
        slug: document.getElementById('booking-slug').value,
        timezone: document.getElementById('booking-timezone').value,
        roomType: document.getElementById('booking-room-type').value,
        durationMinutes: Number(document.getElementById('booking-duration').value),
        bufferBeforeMinutes: Number(document.getElementById('booking-buffer-before').value),
        bufferAfterMinutes: Number(document.getElementById('booking-buffer-after').value),
        minimumNoticeMinutes: Number(document.getElementById('booking-minimum-notice').value),
        bookingWindowDays: Number(document.getElementById('booking-window').value),
        weeklyHours,
    };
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
    if (!canOpenPublicBookingPage()) return;
    window.open(publicBookingUrl(), '_blank');
});
const bookingShareButton = document.getElementById('booking-share');
bookingShareButton.addEventListener('click', async () => {
    if (!canOpenPublicBookingPage()) return;
    try {
        if (isMobile && typeof navigator.share === 'function') {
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
document.getElementById('booking-list').addEventListener('click', async (event) => {
    const joinButton = event.target.closest('.booking-join');
    if (joinButton) {
        window.open(joinButton.dataset.roomUrl, '_blank', 'noopener');
        return;
    }

    const deleteButton = event.target.closest('.booking-delete');
    if (!deleteButton) return;
    const result = await Swal.fire({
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
    if (!result.isConfirmed) return;
    deleteButton.disabled = true;
    try {
        await bookingDelete(deleteButton.dataset.bookingId, result.value.trim());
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
