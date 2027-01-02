'use strict';

// 1 January 2023 is a Sunday, the first day in the saved weekly hours.
const bookingDays = Array.from({ length: 7 }, (_, day) =>
    new Intl.DateTimeFormat(getLocale(), { weekday: 'long', timeZone: 'UTC' }).format(Date.UTC(2023, 0, 1 + day))
);
let bookingProfile = null;
let bookingProfileLoaded = false;
let bookingCanPublish = true;
let bookingEventTypes = [];
let savedBookingForm = '';
let bookingDraftTimer = null;
const BOOKING_DRAFT_SAVE_DELAY_MS = 450;

function bookingDraftStorageKey() {
    return `bookingAvailabilityDraft:${userId || 'anonymous'}`;
}

function clearBookingDraft() {
    clearTimeout(bookingDraftTimer);
    bookingDraftTimer = null;
    try {
        window.localStorage.removeItem(bookingDraftStorageKey());
    } catch (error) {
        console.warn('[Booking draft] Unable to clear draft', error?.message || error);
    }
}

function saveBookingDraftNow() {
    if (!bookingProfileLoaded || !bookingProfile) return;
    const snapshot = collectBookingProfile();
    if (JSON.stringify(snapshot) === savedBookingForm) return clearBookingDraft();
    try {
        window.localStorage.setItem(bookingDraftStorageKey(), JSON.stringify({ profile: snapshot }));
    } catch (error) {
        console.warn('[Booking draft] Unable to save draft', error?.message || error);
    }
}

function queueBookingDraftSave() {
    clearTimeout(bookingDraftTimer);
    bookingDraftTimer = setTimeout(saveBookingDraftNow, BOOKING_DRAFT_SAVE_DELAY_MS);
}

function normalizeBookingDraft(data) {
    const source =
        data && typeof data === 'object' && data.profile && typeof data.profile === 'object' ? data.profile : data;
    if (!source || typeof source !== 'object') return null;

    const weeklyHours = Array.isArray(source.weeklyHours)
        ? source.weeklyHours
              .map((day) => {
                  if (!day || typeof day !== 'object' || !Array.isArray(day.intervals)) return null;
                  const interval = day.intervals[0];
                  if (!interval || typeof interval.start !== 'string' || typeof interval.end !== 'string') return null;
                  return {
                      dayOfWeek: Number(day.dayOfWeek),
                      intervals: [{ start: interval.start, end: interval.end }],
                  };
              })
              .filter((day) => Number.isInteger(day?.dayOfWeek) && day.dayOfWeek >= 0 && day.dayOfWeek <= 6)
        : [];

    return {
        enabled: source.enabled === true,
        displayName: typeof source.displayName === 'string' ? source.displayName : '',
        photoUrl: typeof source.photoUrl === 'string' ? source.photoUrl : '',
        slug: typeof source.slug === 'string' ? source.slug : '',
        theme: typeof source.theme === 'string' ? source.theme : 'light',
        timezone: typeof source.timezone === 'string' ? source.timezone : 'UTC',
        weeklyHours,
    };
}

function applyBookingDraft(draft) {
    document.getElementById('booking-enabled').checked = draft.enabled;
    document.getElementById('booking-display-name').value = draft.displayName;
    document.getElementById('booking-photo-url').value = draft.photoUrl;
    document.getElementById('booking-slug').value = draft.slug;
    const theme = document.querySelector(`input[name="booking-theme"][value="${draft.theme}"]`);
    if (theme) theme.checked = true;
    document.getElementById('booking-timezone').value = draft.timezone;
    renderWeeklyHours(draft.weeklyHours);
    renderBookingPhotoPreview();
    updateUnsavedBookingHint();
}

function restoreBookingDraftIfAvailable() {
    let raw;
    try {
        raw = window.localStorage.getItem(bookingDraftStorageKey());
    } catch (error) {
        console.warn('[Booking draft] Unable to read draft', error?.message || error);
        return;
    }
    if (!raw) return;

    let parsed;
    try {
        parsed = JSON.parse(raw);
    } catch {
        return clearBookingDraft();
    }

    const draft = normalizeBookingDraft(parsed);
    if (!draft) return clearBookingDraft();
    if (JSON.stringify(draft) === savedBookingForm) return clearBookingDraft();
    applyBookingDraft(draft);
}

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
    document.getElementById('booking-premium-badge').hidden = canPublish;
    document.querySelector('.availability-publish').classList.toggle('is-locked', !canPublish);
}

const eventTypeOptions = {
    roomType: Object.entries(ROOM_TYPE_LABELS).map(([value, label]) => [value, `${value} - ${label}`]),
    durationMinutes: [15, 20, 30, 45, 60, 90, 120].map((value) => [value, formatMinutes(value)]),
    bufferBeforeMinutes: [0, 5, 10, 15, 30].map((value) => [
        value,
        value ? t('common.minutes', { count: value }) : t('common.none'),
    ]),
    bufferAfterMinutes: [0, 5, 10, 15, 30].map((value) => [
        value,
        value ? t('common.minutes', { count: value }) : t('common.none'),
    ]),
    minimumNoticeMinutes: [0, 60, 240, 720, 1440, 2880].map((value) => [
        value,
        value ? formatMinutes(value) : t('common.none'),
    ]),
    bookingWindowDays: [14, 30, 60, 90, 180].map((value) => [value, t('common.days', { count: value })]),
};
const eventTypeLabels = {
    roomType: t('common.service'),
    durationMinutes: t('common.duration'),
    bufferBeforeMinutes: t('manage.bufferBefore'),
    bufferAfterMinutes: t('manage.bufferAfter'),
    minimumNoticeMinutes: t('manage.minimumNotice'),
    bookingWindowDays: t('manage.bookingWindow'),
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
    ['1440,60', t('manage.n24HoursAnd1HourBefore')],
    ['1440', t('manage.n24HoursBefore')],
    ['60', t('common.n1HourBefore')],
    ['', t('manage.noReminders')],
];

function reminderLabel(offsets) {
    const key = (offsets || []).join(',');
    const choice = reminderChoices.find(([value]) => value === key);
    if (choice) return choice[1];
    const list = new Intl.ListFormat(getLocale(), { type: 'conjunction' });
    return t('manage.reminderBefore', { times: list.format(offsets.map((minutes) => formatMinutes(minutes))) });
}

function formatMinutes(minutes) {
    if (minutes % 1440 === 0) return t('common.days', { count: minutes / 1440 });
    if (minutes % 60 === 0) return t('common.hours', { count: minutes / 60 });
    if (minutes > 60)
        return `${t('common.hoursAbbr', { value: Math.floor(minutes / 60) })} ${t('common.minutesAbbr', { value: minutes % 60 })}`;
    return t('common.minutes', { count: minutes });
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
                    <input type="time" value="${interval?.start || '09:00'}" aria-label="${t('manage.nameStart', { name })}" />
                    <span>${t('manage.to')}</span>
                    <input type="time" value="${interval?.end || '17:00'}" aria-label="${t('manage.nameEnd', { name })}" />
                </div>
                <span class="weekly-unavailable" ${interval ? 'hidden' : ''}>${t('common.unavailable')}</span>
                <p id="weekly-error-${dayOfWeek}" class="weekly-error" hidden>${t('manage.theEndTimeMustBeAfter')}</p>
            </div>`;
        })
        .join('');

    document.querySelectorAll('.weekly-day input').forEach((checkbox) => {
        checkbox.addEventListener('change', () => {
            const row = checkbox.closest('.weekly-row');
            row.classList.toggle('is-unavailable', !checkbox.checked);
            row.querySelector('.weekly-times').hidden = !checkbox.checked;
            row.querySelector('.weekly-unavailable').hidden = checkbox.checked;
            checkWeeklyRow(row);
        });
    });
    document.querySelectorAll('.weekly-times input').forEach((input) => {
        input.addEventListener('change', () => checkWeeklyRow(input.closest('.weekly-row')));
    });
}

// Marks an available day whose end time is not after its start time.
function checkWeeklyRow(row) {
    const [start, end] = row.querySelectorAll('.weekly-times input');
    const available = row.querySelector('.weekly-day input').checked;
    const valid = !available || (!!start.value && start.value < end.value);
    const error = row.querySelector('.weekly-error');
    error.hidden = valid;
    end.setAttribute('aria-invalid', String(!valid));
    if (valid) end.removeAttribute('aria-describedby');
    else end.setAttribute('aria-describedby', error.id);
    return valid;
}

function validateWeeklyHours() {
    const rows = [...document.querySelectorAll('.weekly-row')];
    if (!rows.some((row) => row.querySelector('.weekly-day input').checked)) {
        popupMessage('warning', t('manage.selectAtLeastOneAvailableDay'));
        return false;
    }
    const invalid = rows.filter((row) => !checkWeeklyRow(row))[0];
    invalid?.querySelector('.weekly-times input:last-of-type').focus();
    return !invalid;
}

function updateUnsavedBookingHint() {
    if (!bookingProfile) return;
    const unsaved = JSON.stringify(collectBookingProfile()) !== savedBookingForm;
    document.getElementById('booking-unsaved').hidden = !unsaved;
}

function publicBookingUrl() {
    return `${window.location.origin}/book/${encodeURIComponent(document.getElementById('booking-slug').value.trim())}`;
}

function canPublishBookingPage() {
    if (bookingCanPublish) return true;
    requirePaidPlan(t('manage.publishingAPublicBookingPageRequires'));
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
    if (!validateWeeklyHours()) return false;
    const turnOn = !document.getElementById('booking-enabled').checked;
    const confirmLabel = turnOn
        ? openPage
            ? t('manage.turnOnAndPreview')
            : t('manage.turnOnAndShare')
        : openPage
          ? t('manage.saveAndPreview')
          : t('manage.saveAndShare');
    let pageTab = null;
    const result = await Swal.fire({
        position: 'top',
        icon: 'question',
        title: turnOn ? t('manage.turnOnBookings') : t('manage.saveChanges'),
        text: turnOn ? t('manage.acceptBookingsIsOffSoYour') : t('manage.yourPageNeedsYourLatestChanges'),
        showCancelButton: true,
        reverseButtons: true,
        confirmButtonText: `<i class="uil uil-check"></i> ${confirmLabel}`,
        cancelButtonText: t('manage.notNow'),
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
                    escapeHtml(tServer(error.response?.data?.message) || t('manage.unableToTurnOnYourBooking'))
                );
                return false;
            }
        },
    });
    if (!result.isConfirmed) return false;
    populateBookingProfile(result.value);
    clearBookingDraft();
    if (openPage) {
        if (pageTab) pageTab.location.replace(publicBookingUrl());
        popupMessage('toast', pageTab ? t('manage.yourBookingPageIsLive') : t('manage.yourBookingPageIsLiveClick'));
    }
    return true;
}

async function openBookingShareDialog(bookingUrl) {
    const content = document.createElement('div');
    content.className = 'booking-share-dialog';
    content.innerHTML = `<canvas class="booking-share-qr" aria-label="${t('manage.bookingPageQrCode')}"></canvas>
        <p>${t('manage.scanTheQrCodeOrCopy')}</p>
        <div class="booking-share-url"><i class="uil uil-link"></i><span></span></div>`;
    content.querySelector('.booking-share-url span').textContent = bookingUrl;

    const result = await Swal.fire({
        position: 'top',
        title: t('manage.shareBookingPage'),
        html: content,
        width: 440,
        showCancelButton: true,
        confirmButtonText: `<i class="uil uil-copy"></i> ${t('manage.copyUrl')}`,
        reverseButtons: true,
        cancelButtonText: t('common.cancel'),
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
    popupMessage('toast', t('manage.bookingLinkCopied'));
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
    savedBookingForm = JSON.stringify(collectBookingProfile());
    updateUnsavedBookingHint();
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
        list.innerHTML = `<div class="booking-empty"><i class="uil uil-calendar-slash"></i><strong>${t('manage.noUpcomingBookings')}</strong><span>${t('manage.confirmedGuestMeetingsWillAppearHere')}</span></div>`;
        return;
    }
    list.innerHTML = upcoming
        .slice(0, 20)
        .map((booking) => {
            const date = new Intl.DateTimeFormat(getLocale(), {
                month: 'short',
                day: 'numeric',
                weekday: 'short',
            }).format(new Date(booking.startAt));
            const time = new Intl.DateTimeFormat(getLocale(), { hour: 'numeric', minute: '2-digit' }).format(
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
                ? `<button type="button" class="booking-action booking-join" data-room-url="${escapeHtml(booking.roomUrl)}"><i class="uil uil-video"></i> ${t('common.join')}</button>`
                : '';
            const notes = booking.guestNotes ? [{ label: t('manage.notes'), value: booking.guestNotes }] : [];
            const answers = guestAnswersHtml([...notes, ...(booking.answers || [])]);
            const guestDetails = answers
                ? `<details class="booking-answers"><summary>${t('manage.notesAndAnswers')}</summary>${answers}</details>`
                : '';
            return `<article class="booking-item"><div class="booking-date"><strong>${date}</strong><span>${time}</span></div><div class="booking-guest"><span class="booking-avatar">${safeInitials.innerHTML}</span><div><strong>${safeName.innerHTML}</strong><span>${safeEmail.innerHTML}</span>${booking.eventTypeTitle ? `<span class="booking-type">${escapeHtml(booking.eventTypeTitle)}</span>` : ''}</div></div>${guestDetails}<div class="booking-item-footer"><span class="booking-confirmed">${booking.rescheduleCount ? t('manage.rescheduled') : t('manage.confirmed')}</span><div class="booking-actions">${joinButton}<button type="button" class="booking-action booking-delete" data-booking-id="${bookingId}"><i class="uil uil-trash-alt"></i> ${t('common.delete')}</button></div></div></article>`;
        })
        .join('');
}

const calendarIcons = { google: 'uil-google', microsoft: 'uil-microsoft' };
const calendarRedirectMessages = {
    denied: t('manage.calendarAccessWasNotGranted'),
    expired: t('manage.theCalendarConnectionRequestExpiredPlease'),
    failed: t('manage.unableToConnectTheCalendarPlease'),
};

function renderCalendarConnections(connections) {
    const available = connections.filter((connection) => connection.available || connection.connected);
    document.getElementById('booking-calendars-section').hidden = !available.length;
    document.getElementById('booking-calendars').innerHTML = available
        .map((connection) => {
            const provider = escapeHtml(connection.provider);
            const label = escapeHtml(connection.label);
            const account = connection.connected
                ? escapeHtml(connection.accountEmail || t('manage.connected'))
                : connection.available
                  ? t('manage.notConnected')
                  : t('manage.notConfiguredOnThisServer');
            const connectButton = (text) =>
                `<button type="button" class="availability-secondary calendar-connect" ${connection.available ? '' : 'disabled'}><i class="uil uil-link-add"></i> ${text}</button>`;
            const disconnectButton = `<button type="button" class="availability-secondary calendar-disconnect"><i class="uil uil-link-broken"></i> ${t('manage.disconnect')}</button>`;
            const hasError = connection.connected && connection.status === 'error';
            const action = connection.connected
                ? `${hasError ? connectButton(t('manage.reconnect')) : ''}${disconnectButton}`
                : connectButton(t('manage.connect'));
            const options = connection.connected
                ? `<div class="calendar-connection-options">
                    <label><input type="checkbox" data-setting="checkConflicts" ${connection.checkConflicts ? 'checked' : ''} /><span>${t('manage.checkForConflicts')}</span></label>
                    <label><input type="checkbox" data-setting="addBookings" ${connection.addBookings ? 'checked' : ''} /><span>${t('manage.addNewBookingsToThisCalendar')}</span></label>
                </div>`
                : '';
            const error = hasError
                ? `<p class="calendar-connection-error"><i class="uil uil-exclamation-triangle"></i> ${escapeHtml(tServer(connection.lastError) || t('manage.calendarSyncFailed'))}</p>`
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
    const label = params.get('provider') === 'microsoft' ? t('common.outlookCalendar') : t('common.googleCalendar');
    if (outcome === 'connected') return popupMessage('toast', t('manage.labelConnected', { label }));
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
        restoreBookingDraftIfAvailable();
        applyBookingPlanAccess(await resolveBookingPlanAccess());
        bookingProfileLoaded = true;
        document.getElementById('availability-content').hidden = false;
        await Promise.all([loadManagedBookings(), loadCalendarConnections()]);
    } catch (error) {
        popupMessage('error', tServer(error.response?.data?.message) || t('manage.unableToLoadBookingAvailability'));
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

document.getElementById('availability-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!bookingCanPublish) {
        requirePaidPlan(t('manage.publicBookingAutomaticRoomCreationAnd'));
        return;
    }
    const saveButton = document.getElementById('booking-save');
    const data = collectBookingProfile();
    if (!validateWeeklyHours()) return;
    saveButton.disabled = true;
    saveButton.innerHTML = `<i class="uil uil-spinner-alt booking-spin"></i> ${t('manage.saving')}`;
    try {
        populateBookingProfile(await bookingUpdateProfile(data));
        clearBookingDraft();
        popupMessage('toast', t('manage.availabilitySaved'));
    } catch (error) {
        popupMessage('error', tServer(error.response?.data?.message) || t('manage.unableToSaveAvailability'));
    } finally {
        saveButton.disabled = false;
        saveButton.innerHTML = `<i class="uil uil-check"></i> ${t('common.saveAvailability')}`;
    }
});

// Accept bookings sits in the page header, outside the form, but is saved with it.
document.getElementById('dsAvailability').addEventListener('input', () => {
    updateUnsavedBookingHint();
    queueBookingDraftSave();
});
document.getElementById('dsAvailability').addEventListener('change', () => {
    updateUnsavedBookingHint();
    queueBookingDraftSave();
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
                title: bookingProfile.title || t('manage.bookAMeeting'),
                text: t('manage.bookAMeetingWithDisplayName', { displayName: bookingProfile.displayName }),
                url: publicBookingUrl(),
            });
        } else {
            await openBookingShareDialog(publicBookingUrl());
        }
    } catch (error) {
        if (error.name !== 'AbortError') {
            console.error('[Web Share] - BOOKING PAGE ERROR', error);
            popupMessage('error', t('manage.unableToShareTheBookingPage'));
        }
    }
});
document.getElementById('booking-view-plans').addEventListener('click', () => openURL('/pricing'));
document.getElementById('booking-refresh').addEventListener('click', loadManagedBookings);
function confirmBookingCancellation() {
    return Swal.fire({
        position: 'top',
        icon: 'warning',
        title: t('manage.cancelAndDeleteBooking'),
        text: t('manage.attendeesWillReceiveACancellationNotification'),
        input: 'textarea',
        inputLabel: t('manage.reasonForCancellationOptional'),
        inputPlaceholder: t('manage.brieflyExplainWhyTheMeetingIs'),
        inputAttributes: { maxlength: '500', 'aria-label': t('manage.cancellationReason') },
        showCancelButton: true,
        focusCancel: true,
        customClass: { confirmButton: 'swal-action-danger' },
        confirmButtonText: `<i class="uil uil-trash-alt"></i> ${t('common.cancelBooking')}`,
        cancelButtonText: t('manage.keepBooking'),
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
        popupMessage('toast', t('manage.bookingDeleted'));
    } catch (error) {
        deleteButton.disabled = false;
        popupMessage('error', tServer(error.response?.data?.message) || t('manage.unableToDeleteBooking'));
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
            requirePaidPlan(t('manage.calendarSyncRequiresAPaidPlan'));
            return;
        }
        button.disabled = true;
        try {
            const { url } = await bookingCalendarConnect(provider);
            window.location.assign(url);
        } catch (error) {
            button.disabled = false;
            popupMessage('error', tServer(error.response?.data?.message) || t('manage.unableToConnectTheCalendar'));
        }
        return;
    }

    const result = await Swal.fire({
        position: 'top',
        icon: 'warning',
        title: t('manage.disconnectLabel', { label }),
        text: t('manage.busyTimesWillNoLongerBe'),
        showCancelButton: true,
        focusCancel: true,
        customClass: { confirmButton: 'swal-action-danger' },
        confirmButtonText: `<i class="uil uil-link-broken"></i> ${t('manage.disconnect')}`,
        cancelButtonText: t('common.cancel'),
        reverseButtons: true,
        showClass: { popup: 'animate__animated animate__fadeInDown' },
        hideClass: { popup: 'animate__animated animate__fadeOutUp' },
    });
    if (!result.isConfirmed) return;
    button.disabled = true;
    try {
        await bookingCalendarDisconnect(provider);
        await loadCalendarConnections();
        popupMessage('toast', t('manage.labelDisconnected', { label }));
    } catch (error) {
        button.disabled = false;
        popupMessage('error', tServer(error.response?.data?.message) || t('manage.unableToDisconnectTheCalendar'));
    }
});
document.getElementById('booking-calendars').addEventListener('change', async (event) => {
    const checkbox = event.target.closest('input[data-setting]');
    if (!checkbox) return;
    const provider = checkbox.closest('.calendar-connection').dataset.provider;
    checkbox.disabled = true;
    try {
        await bookingCalendarUpdate(provider, { [checkbox.dataset.setting]: checkbox.checked });
        popupMessage('toast', t('manage.calendarSyncUpdated'));
    } catch (error) {
        checkbox.checked = !checkbox.checked;
        popupMessage('error', tServer(error.response?.data?.message) || t('manage.unableToUpdateCalendarSync'));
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
            const lockedHint = t('manage.yourOnlyActiveMeetingTypeUse');
            const facts = [formatMinutes(type.durationMinutes), type.roomType];
            const offsets = Array.isArray(type.reminderOffsets) ? type.reminderOffsets : [1440, 60];
            facts.push(
                offsets.length
                    ? t('manage.remindersList', { times: offsets.map(shortLead).join(' + ') })
                    : t('manage.noRemindersShort')
            );
            if (type.bufferAfterMinutes) facts.push(t('manage.bufferMinutes', { value: type.bufferAfterMinutes }));
            return `<article class="event-type-card ${type.enabled ? '' : 'is-off'}" data-id="${escapeHtml(String(type._id))}">
                <div class="event-type-main">
                    <strong>${escapeHtml(type.title)}</strong>
                    <span>${escapeHtml(facts.join(' · '))}</span>
                    <code>/${escapeHtml(bookingProfile?.slug || '')}/${escapeHtml(type.slug)}</code>
                </div>
                <div class="event-type-actions">
                    <label class="availability-publish event-type-toggle ${locked ? 'is-locked' : ''}" title="${locked ? lockedHint : t('manage.acceptBookingsForThisType')}">
                        <input type="checkbox" data-action="toggle" ${type.enabled ? 'checked' : ''} ${locked ? 'disabled' : ''} aria-label="${t('manage.turnTitleOnOrOff', { title: escapeHtml(type.title) })}" />
                        <span class="availability-switch" aria-hidden="true"></span>
                    </label>
                    <button type="button" class="booking-action" data-action="copy" aria-label="${t('common.copyLink')}"><i class="uil uil-copy"></i></button>
                    <button type="button" class="booking-action" data-action="edit"><i class="uil uil-pen"></i> ${t('manage.edit')}</button>
                    ${locked ? '' : `<button type="button" class="booking-action booking-delete" data-action="delete" aria-label="${t('manage.deleteTitle', { title: escapeHtml(type.title) })}"><i class="uil uil-trash-alt"></i></button>`}
                </div>
            </article>`;
        })
        .join('');
}

function eventTypeSelect(field, value) {
    const options = [...eventTypeOptions[field]];
    if (!options.some(([optionValue]) => String(optionValue) === String(value))) {
        options.push([
            value,
            field === 'bookingWindowDays' ? t('common.days', { count: Number(value) }) : formatMinutes(Number(value)),
        ]);
    }
    return `<label>${eventTypeLabels[field]}<select id="et-${field}">${options
        .map(
            ([optionValue, label]) =>
                `<option value="${optionValue}" ${String(optionValue) === String(value) ? 'selected' : ''}>${escapeHtml(label)}</option>`
        )
        .join('')}</select></label>`;
}

function shortLead(minutes) {
    if (minutes % 1440 === 0) return t('common.hoursAbbr', { value: minutes / 60 });
    if (minutes % 60 === 0) return t('common.hoursAbbr', { value: minutes / 60 });
    return t('common.minutesAbbr', { value: minutes });
}

function reminderSelect(offsets) {
    const key = (Array.isArray(offsets) ? offsets : [1440, 60]).join(',');
    const choices = reminderChoices.some(([value]) => value === key)
        ? reminderChoices
        : [[key, reminderLabel(offsets)], ...reminderChoices];
    return `<label class="full-width">${t('manage.emailRemindersToYouAndThe')}<select id="et-reminders">${choices
        .map(
            ([value, label]) =>
                `<option value="${value}" ${value === key ? 'selected' : ''}>${escapeHtml(label)}</option>`
        )
        .join('')}</select></label>`;
}

async function openEventTypeDialog(type) {
    const values = { ...eventTypeDefaults, ...(type || {}) };
    let questionsEditor;
    const result = await Swal.fire({
        position: 'top',
        title: type ? t('manage.editMeetingType') : t('common.newMeetingType'),
        width: 620,
        html: `<form class="event-type-form availability-grid two-columns">
            <label class="full-width">${t('common.title')}<input id="et-title" type="text" maxlength="120" placeholder="${t('manage.eG15MinIntroCall')}" value="${escapeHtml(values.title)}" /></label>
            <label class="full-width">${t('manage.link')}<span class="availability-url-field"><span>/book/${escapeHtml(bookingProfile?.slug || '')}/</span><input id="et-slug" type="text" maxlength="50" placeholder="${t('manage.createdFromTheTitle')}" value="${escapeHtml(values.slug)}" /></span></label>
            <label class="full-width">${t('common.description')}<textarea id="et-description" rows="2" maxlength="1000">${escapeHtml(values.description)}</textarea></label>
            ${Object.keys(eventTypeLabels)
                .map((field) => eventTypeSelect(field, values[field]))
                .join('')}
            ${reminderSelect(values.reminderOffsets)}
            <div id="et-questions" class="full-width"></div>
        </form>`,
        showCancelButton: true,
        reverseButtons: true,
        confirmButtonText: `<i class="uil uil-check"></i> ${type ? t('common.save') : t('manage.create')}`,
        cancelButtonText: t('common.cancel'),
        showLoaderOnConfirm: true,
        didOpen: (popup) => {
            popup.querySelector('.event-type-form').addEventListener('submit', (event) => event.preventDefault());
            questionsEditor = createQuestionsEditor(document.getElementById('et-questions'), values.questions);
            document.getElementById('et-title').focus();
        },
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
            data.questions = questionsEditor.get();
            if (!data.title) {
                Swal.showValidationMessage(t('manage.enterATitle'));
                return false;
            }
            try {
                return type ? await eventTypeUpdate(type._id, data) : await eventTypeCreate(data);
            } catch (error) {
                const message = error.response?.data?.message;
                if (!questionsEditor.showError(message)) {
                    Swal.showValidationMessage(tServer(message) || t('manage.unableToSaveTheMeetingType'));
                }
                return false;
            }
        },
    });
    if (!result.isConfirmed) return;
    bookingEventTypes = await eventTypeList();
    renderEventTypes();
    popupMessage('toast', type ? t('manage.meetingTypeSaved') : t('manage.meetingTypeCreated'));
}

document.getElementById('event-type-add').addEventListener('click', () => {
    if (!bookingCanPublish) return requirePaidPlan(t('manage.meetingTypesRequireAPaidPlan'));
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
        return popupMessage('toast', t('manage.meetingLinkCopied'));
    }
    if (!bookingCanPublish) return requirePaidPlan(t('manage.meetingTypesRequireAPaidPlan'));
    if (action === 'edit') return openEventTypeDialog(type);
    const confirmed = await Swal.fire({
        position: 'top',
        icon: 'warning',
        title: t('manage.deleteTitle2', { title: type.title }),
        text: t('manage.itsLinkStopsWorkingExistingBookings'),
        showCancelButton: true,
        focusCancel: true,
        reverseButtons: true,
        customClass: { confirmButton: 'swal-action-danger' },
        confirmButtonText: `<i class="uil uil-trash-alt"></i> ${t('common.delete')}`,
        cancelButtonText: t('manage.keep'),
    });
    if (!confirmed.isConfirmed) return;
    try {
        await eventTypeDelete(type._id);
        bookingEventTypes = await eventTypeList();
        renderEventTypes();
        popupMessage('toast', t('manage.meetingTypeDeleted'));
    } catch (error) {
        popupMessage('warning', tServer(error.response?.data?.message) || t('manage.unableToDeleteTheMeetingType'));
    }
});

document.getElementById('event-type-list').addEventListener('change', async (event) => {
    const checkbox = event.target.closest('input[data-action="toggle"]');
    if (!checkbox) return;
    const type = bookingEventTypes.find((item) => item._id === checkbox.closest('.event-type-card').dataset.id);
    if (!bookingCanPublish) {
        checkbox.checked = !checkbox.checked;
        return requirePaidPlan(t('manage.meetingTypesRequireAPaidPlan'));
    }
    checkbox.disabled = true;
    try {
        const updated = await eventTypeUpdate(type._id, { enabled: checkbox.checked });
        Object.assign(type, updated);
        renderEventTypes();
        popupMessage('toast', updated.enabled ? t('manage.meetingTypeTurnedOn') : t('manage.meetingTypeTurnedOff'));
    } catch (error) {
        checkbox.checked = !checkbox.checked;
        checkbox.disabled = false;
        popupMessage('warning', tServer(error.response?.data?.message) || t('manage.unableToUpdateTheMeetingType'));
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
window.addEventListener('beforeunload', saveBookingDraftNow);
