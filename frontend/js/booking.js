'use strict';

const bookingApiPath = '/api/v1/booking';
const bookingPathParts = window.location.pathname.split('/').filter(Boolean);
const isCancellationPage = bookingPathParts[1] === 'cancel';
const bookingIdentifier = decodeURIComponent(bookingPathParts[isCancellationPage ? 2 : 1] || '');
// /book/<host>/<type> books a specific meeting type; /book/<host> lists them (or opens the only one).
let eventTypeSlug = isCancellationPage ? '' : decodeURIComponent(bookingPathParts[2] || '');
let publicProfile;
let publicSlots = [];
let selectedDate;
let selectedSlot;
// Set when a guest moves an existing booking from the manage link (/book/cancel/:token).
let rescheduling = false;
const confirmButtonHtml = () =>
    rescheduling
        ? `<i class="uil uil-calendar-check"></i> ${t('booking.confirmNewTime')}`
        : `<i class="uil uil-calendar-check"></i> ${t('booking.confirmBooking')}`;

// Keeps the browser toolbar in the theme's background colour, also when an Auto theme switches.
function syncBrowserColor() {
    const canvas = getComputedStyle(document.documentElement).getPropertyValue('--canvas').trim();
    if (canvas) document.querySelector('meta[name="theme-color"]').content = canvas;
}

function announceBookingStatus(message) {
    const status = document.getElementById('booking-status');
    status.textContent = message;
    status.hidden = !message;
}

function setActionError(id, message = '') {
    const error = document.getElementById(id);
    error.textContent = message;
    error.hidden = !message;
}

function showBookingError(message) {
    document.getElementById('booking-loading').hidden = true;
    document.getElementById('booking-shell').hidden = true;
    document.getElementById('booking-error-text').textContent = message;
    document.getElementById('booking-error').hidden = false;
}

function timezoneDateKey(date, timezone) {
    const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: timezone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).formatToParts(date);
    const values = Object.fromEntries(
        parts.filter((part) => part.type !== 'literal').map((part) => [part.type, part.value])
    );
    return `${values.year}-${values.month}-${values.day}`;
}

function addDateKey(value, days) {
    const date = new Date(`${value}T12:00:00.000Z`);
    date.setUTCDate(date.getUTCDate() + days);
    return date.toISOString().slice(0, 10);
}

function dateFromKey(value) {
    return new Date(`${value}T12:00:00.000Z`);
}

function fillTimezoneSelect() {
    const select = document.getElementById('guest-timezone');
    let zones;
    try {
        zones = Intl.supportedValuesOf('timeZone');
    } catch (_) {
        zones = [Intl.DateTimeFormat().resolvedOptions().timeZone, 'UTC', 'Europe/London', 'America/New_York'];
    }
    const local = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    select.innerHTML = [...new Set(zones)]
        .map((zone) => `<option value="${zone}">${zone.replaceAll('_', ' ')}</option>`)
        .join('');
    select.value = local;
    select.addEventListener('change', () => {
        selectedDate = timezoneDateKey(new Date(), select.value);
        renderDates();
        renderSlots();
    });
}

function renderDates() {
    const timezone = document.getElementById('guest-timezone').value;
    const firstDate = timezoneDateKey(new Date(), timezone);
    const rail = document.getElementById('date-rail');
    rail.innerHTML = Array.from({ length: 14 }, (_, index) => addDateKey(firstDate, index))
        .map((key) => {
            const date = dateFromKey(key);
            const weekday = new Intl.DateTimeFormat(getLocale(), { weekday: 'short', timeZone: 'UTC' }).format(date);
            const day = new Intl.DateTimeFormat(getLocale(), { day: 'numeric', timeZone: 'UTC' }).format(date);
            const hasSlots = publicSlots.some((slot) => timezoneDateKey(new Date(slot), timezone) === key);
            const isSelected = key === selectedDate;
            return `<button type="button" role="tab" aria-selected="${isSelected}" tabindex="${isSelected ? '0' : '-1'}" data-date="${key}" class="date-button ${isSelected ? 'active' : ''}" ${hasSlots ? '' : 'disabled'}><span>${weekday}</span><strong>${day}</strong><i></i></button>`;
        })
        .join('');
    rail.querySelectorAll('button:not(:disabled)').forEach((button) => {
        button.addEventListener('click', () => {
            selectedDate = button.dataset.date;
            renderDates();
            renderSlots();
        });
    });
}

function handleDateKeydown(event) {
    const dates = [...document.querySelectorAll('.date-button:not(:disabled)')];
    const currentIndex = dates.indexOf(event.target);
    if (currentIndex < 0 || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    let nextIndex = currentIndex;
    if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = dates.length - 1;
    else nextIndex = (currentIndex + (event.key === 'ArrowRight' ? 1 : -1) + dates.length) % dates.length;
    dates[nextIndex].click();
    document.querySelector(`[data-date="${selectedDate}"]`)?.focus();
}

function renderSlots() {
    const timezone = document.getElementById('guest-timezone').value;
    const slots = publicSlots.filter((slot) => timezoneDateKey(new Date(slot), timezone) === selectedDate);
    const date = dateFromKey(selectedDate);
    document.getElementById('selected-date-label').textContent = new Intl.DateTimeFormat(getLocale(), {
        weekday: 'long',
        month: 'long',
        day: 'numeric',
        timeZone: 'UTC',
    }).format(date);
    document.getElementById('slot-count').textContent = t('booking.slotCount', { count: slots.length });
    const grid = document.getElementById('slot-grid');
    grid.innerHTML = slots.length
        ? slots
              .map(
                  (slot) =>
                      `<button type="button" data-slot="${slot}">${new Intl.DateTimeFormat(getLocale(), { timeZone: timezone, hour: 'numeric', minute: '2-digit' }).format(new Date(slot))}</button>`
              )
              .join('')
        : `<div class="no-slots"><i class="uil uil-clock"></i><strong>${t('booking.noTimesAvailable')}</strong><span>${t('booking.chooseAnotherDayOrTimezone')}</span></div>`;
    grid.querySelectorAll('button').forEach((button) =>
        button.addEventListener('click', () => selectSlot(button.dataset.slot))
    );
}

function selectSlot(slot) {
    selectedSlot = slot;
    const timezone = document.getElementById('guest-timezone').value;
    const value = new Intl.DateTimeFormat(getLocale(), {
        timeZone: timezone,
        weekday: 'long',
        month: 'long',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
        timeZoneName: 'short',
    }).format(new Date(slot));
    document.getElementById('selected-time-label').textContent = value;
    document.getElementById('selected-time-fact').hidden = false;
    document.getElementById('slot-step').hidden = true;
    document.getElementById('details-step').hidden = false;
    setActionError('booking-form-error');
    announceBookingStatus(t('booking.selectedValue', { value }));
    if (rescheduling) document.getElementById('confirm-booking').focus();
    else document.getElementById('guest-name').focus();
}

function formatFull(value, timezone) {
    return new Intl.DateTimeFormat(getLocale(), {
        timeZone: timezone,
        dateStyle: 'full',
        timeStyle: 'short',
    }).format(new Date(value));
}

function applyRescheduleMode(currentStartAt) {
    const timezone = document.getElementById('guest-timezone').value;
    document.getElementById('guest-fields').hidden = true;
    document.getElementById('privacy-note').hidden = true;
    document.getElementById('details-title').textContent = t('booking.confirmYourNewTime');
    const current = document.getElementById('current-time-label');
    setRichText(current, t('booking.movingFrom'), [document.createElement('s')]);
    current.querySelector('s').textContent = formatFull(currentStartAt, timezone);
    document.getElementById('current-time-fact').hidden = false;
    document.getElementById('confirm-booking').innerHTML = confirmButtonHtml();
    ['guest-name', 'guest-email'].forEach((id) => document.getElementById(id).removeAttribute('required'));
}

function publicBookingPath() {
    const type = eventTypeSlug ? `/${encodeURIComponent(eventTypeSlug)}` : '';
    return `${bookingApiPath}/public/${encodeURIComponent(bookingIdentifier)}${type}`;
}

function hostInitials(name) {
    return String(name || '')
        .split(/\s+/)
        .slice(0, 2)
        .map((part) => [...part][0] || '')
        .join('')
        .toUpperCase();
}

// Shows the host photo when it loads, otherwise the initials.
function setHostAvatar(element, name, photoUrl, fallbackHtml) {
    element.replaceChildren();
    if (fallbackHtml) element.innerHTML = fallbackHtml;
    else element.textContent = hostInitials(name);
    if (!photoUrl || !/^https:\/\//i.test(photoUrl)) return;
    const image = new Image();
    image.alt = name || t('booking.host');
    image.referrerPolicy = 'no-referrer';
    image.onload = () => {
        element.replaceChildren(image);
        element.classList.add('has-photo');
    };
    image.src = photoUrl;
}

function showTypeChooser(profile) {
    setHostAvatar(document.getElementById('chooser-avatar'), profile.displayName, profile.photoUrl);
    document.getElementById('chooser-host').textContent = profile.displayName;
    const list = document.getElementById('type-list');
    list.replaceChildren(
        ...profile.eventTypes.map((type) => {
            const card = document.createElement('a');
            card.className = 'type-card';
            card.href = `/book/${encodeURIComponent(profile.slug)}/${encodeURIComponent(type.slug)}`;
            card.appendChild(document.createElement('strong')).textContent = type.title;
            card.appendChild(document.createElement('span')).textContent = t('common.minutesAbbr', {
                value: type.durationMinutes,
            });
            if (type.description) card.appendChild(document.createElement('p')).textContent = type.description;
            return card;
        })
    );
    document.title = `${t('booking.bookAMeetingWith', { host: profile.displayName })} | MiroTalk`;
    document.getElementById('booking-loading').hidden = true;
    document.getElementById('type-chooser').hidden = false;
}

async function loadBookingEntry() {
    if (eventTypeSlug) return loadPublicBooking();
    try {
        const response = await axios.get(`${bookingApiPath}/public/${encodeURIComponent(bookingIdentifier)}`);
        const types = response.data.eventTypes || [];
        if (types.length > 1) return showTypeChooser(response.data);
        eventTypeSlug = types[0]?.slug || '';
        return loadPublicBooking();
    } catch (error) {
        showBookingError(tServer(error.response?.data?.message) || t('booking.thisBookingPageCouldNotBe'));
    }
}

function slotsUrl() {
    return rescheduling
        ? `${bookingApiPath}/reschedule/${encodeURIComponent(bookingIdentifier)}/slots`
        : `${publicBookingPath()}/slots`;
}

let timezoneReady = false;

async function loadPublicBooking() {
    if (!timezoneReady) {
        fillTimezoneSelect();
        timezoneReady = true;
    }
    const now = new Date();
    const rangeEnd = new Date(now.getTime() + 15 * 86400000);
    try {
        const response = await axios.get(slotsUrl(), {
            params: { from: now.toISOString(), to: rangeEnd.toISOString() },
        });
        publicProfile = response.data.profile;
        publicSlots = response.data.slots;
        setHostAvatar(document.getElementById('host-avatar'), publicProfile.displayName, publicProfile.photoUrl);
        document.getElementById('host-name').textContent = publicProfile.displayName;
        document.getElementById('event-title').textContent = publicProfile.title;
        document.getElementById('event-description').textContent = publicProfile.description;
        document.getElementById('event-description').hidden = !publicProfile.description;
        document.getElementById('event-duration').textContent = t('common.minutes', {
            count: publicProfile.durationMinutes,
        });
        selectedDate = timezoneDateKey(
            publicSlots.length ? new Date(publicSlots[0]) : now,
            document.getElementById('guest-timezone').value
        );
        renderDates();
        renderSlots();
        document.title = `${t('booking.titleWithHost', { title: publicProfile.title, host: publicProfile.displayName })} | MiroTalk`;
        if (rescheduling) applyRescheduleMode(response.data.currentStartAt);
        document.getElementById('booking-loading').hidden = true;
        document.getElementById('booking-shell').hidden = false;
    } catch (error) {
        showBookingError(tServer(error.response?.data?.message) || t('booking.thisBookingPageCouldNotBe'));
    }
}

document.getElementById('back-to-slots').addEventListener('click', () => {
    document.getElementById('details-step').hidden = true;
    document.getElementById('slot-step').hidden = false;
    setActionError('booking-form-error');
    document.querySelector(`[data-date="${selectedDate}"]`)?.focus();
});

document.getElementById('date-rail').addEventListener('keydown', handleDateKeydown);

document.getElementById('details-step').addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = document.getElementById('confirm-booking');
    setActionError('booking-form-error');
    button.disabled = true;
    button.innerHTML = `<i class="uil uil-spinner-alt spin"></i> ${t('booking.reservingTime')}`;
    if (rescheduling) {
        await submitReschedule(button);
        return;
    }
    try {
        const response = await axios.post(publicBookingPath(), {
            startAt: selectedSlot,
            name: document.getElementById('guest-name').value,
            email: document.getElementById('guest-email').value,
            notes: document.getElementById('guest-notes').value,
        });
        const result = response.data;
        const timezone = document.getElementById('guest-timezone').value;
        document.getElementById('details-step').hidden = true;
        document.getElementById('confirmation-email').textContent = document.getElementById('guest-email').value;
        document.getElementById('confirmation-title').textContent = result.title;
        document.getElementById('confirmation-time').textContent = new Intl.DateTimeFormat(getLocale(), {
            timeZone: timezone,
            dateStyle: 'full',
            timeStyle: 'short',
        }).format(new Date(result.startAt));
        document.getElementById('join-meeting').href = result.roomUrl;
        document.getElementById('cancel-booking-link').href = result.cancelUrl;
        document.getElementById('confirmation-step').hidden = false;
    } catch (error) {
        const message = tServer(error.response?.data?.message) || t('booking.theBookingCouldNotBeConfirmed');
        if (error.response?.status === 409) {
            await loadPublicBooking();
            document.getElementById('details-step').hidden = true;
            document.getElementById('slot-step').hidden = false;
        }
        setActionError('booking-form-error', message);
    } finally {
        button.disabled = false;
        button.innerHTML = confirmButtonHtml();
    }
});

async function submitReschedule(button) {
    try {
        const response = await axios.post(`${bookingApiPath}/reschedule/${encodeURIComponent(bookingIdentifier)}`, {
            startAt: selectedSlot,
        });
        const result = response.data;
        const timezone = document.getElementById('guest-timezone').value;
        document.getElementById('details-step').hidden = true;
        document.getElementById('current-time-fact').hidden = true;
        document.getElementById('confirmation-label').textContent = t('booking.bookingRescheduled');
        document.getElementById('confirmation-heading').textContent = t('booking.yourMeetingWasMoved');
        document.getElementById('confirmation-text').textContent = t('booking.anUpdatedCalendarInvitationIsOn');
        document.getElementById('confirmation-title').textContent = result.title;
        document.getElementById('confirmation-time').textContent = formatFull(result.startAt, timezone);
        document.getElementById('join-meeting').href = result.roomUrl;
        document.getElementById('join-meeting').hidden = !result.roomUrl;
        document.getElementById('cancel-booking-link').href = window.location.pathname;
        document.getElementById('confirmation-step').hidden = false;
    } catch (error) {
        const message = tServer(error.response?.data?.message) || t('booking.theBookingCouldNotBeRescheduled');
        if (error.response?.status === 409) {
            await loadPublicBooking();
            document.getElementById('details-step').hidden = true;
            document.getElementById('slot-step').hidden = false;
        }
        setActionError('booking-form-error', message);
    } finally {
        button.disabled = false;
        button.innerHTML = confirmButtonHtml();
    }
}

async function loadCancellation() {
    document.getElementById('booking-loading').hidden = true;
    try {
        const response = await axios.get(`${bookingApiPath}/cancel/${encodeURIComponent(bookingIdentifier)}`);
        const booking = response.data;
        const time = new Intl.DateTimeFormat(getLocale(), { dateStyle: 'full', timeStyle: 'short' }).format(
            new Date(booking.startAt)
        );
        const canceled = booking.status === 'canceled';
        const meeting =
            booking.title && booking.host
                ? t('booking.titleWithHost', { title: booking.title, host: booking.host })
                : t('booking.yourMeeting');
        document.getElementById('cancellation-copy').textContent = canceled
            ? t('booking.thisMeetingScheduledForTimeHas', { time })
            : t('booking.meetingIsScheduledForTimeMove', { meeting, time });
        document.getElementById('cancel-confirm').hidden = canceled;
        if (!canceled) {
            const icon = document.getElementById('cancellation-icon');
            icon.classList.add('is-manage');
            setHostAvatar(icon, booking.host, booking.hostPhotoUrl, '<i class="uil uil-calendar-alt"></i>');
        }
        document.getElementById('reschedule-start').hidden = canceled || !booking.canReschedule;
        const blocked = document.getElementById('reschedule-blocked');
        blocked.textContent = tServer(booking.rescheduleBlockedReason) || '';
        blocked.hidden = canceled || booking.canReschedule || !booking.rescheduleBlockedReason;
        document.getElementById('cancellation-title').textContent = canceled
            ? t('common.bookingCanceled')
            : t('booking.manageYourBooking');
        document.getElementById('cancellation-shell').hidden = false;
    } catch (error) {
        showBookingError(tServer(error.response?.data?.message) || t('booking.thisCancellationLinkIsInvalid'));
    }
}

document.getElementById('cancel-confirm').addEventListener('click', async () => {
    const button = document.getElementById('cancel-confirm');
    setActionError('cancellation-error');
    button.disabled = true;
    try {
        await axios.post(`${bookingApiPath}/cancel/${encodeURIComponent(bookingIdentifier)}`);
        document.getElementById('cancellation-icon').classList.add('canceled');
        document.getElementById('cancellation-icon').innerHTML = '<i class="uil uil-check"></i>';
        document.getElementById('cancellation-title').textContent = t('common.bookingCanceled');
        document.getElementById('cancellation-copy').textContent = t('booking.theTimeHasBeenReleasedAnd');
        button.hidden = true;
        document.getElementById('reschedule-start').hidden = true;
        document.getElementById('reschedule-blocked').hidden = true;
    } catch (error) {
        setActionError(
            'cancellation-error',
            tServer(error.response?.data?.message) || t('booking.unableToCancelThisBooking')
        );
        button.disabled = false;
    }
});

document.getElementById('reschedule-start').addEventListener('click', async () => {
    rescheduling = true;
    document.getElementById('cancellation-shell').hidden = true;
    document.getElementById('booking-loading').hidden = false;
    await loadPublicBooking();
});

syncBrowserColor();
window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', syncBrowserColor);

isCancellationPage ? loadCancellation() : loadBookingEntry();
