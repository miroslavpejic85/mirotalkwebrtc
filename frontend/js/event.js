'use strict';

let publicEvent;

// /event/<slug> is the public page, /event/registration/<token> the one linked in the registration email.
const [, registrationToken] = window.location.pathname.match(/^\/event\/registration\/([^/]+)/) || [];
const eventsApiPath = '/api/v1/events';

// The registration link is personal: sharing always uses the public page.
function publicEventUrl() {
    return `${window.location.origin}/event/${encodeURIComponent(publicEvent.slug)}`;
}

function showEventError(message) {
    document.getElementById('event-loading').hidden = true;
    document.getElementById('event-shell').hidden = true;
    document.getElementById('event-error-text').textContent = message;
    document.getElementById('event-error').hidden = false;
}

function escapeCalendarText(value) {
    return String(value || '')
        .replaceAll('\\', '\\\\')
        .replaceAll('\n', '\\n')
        .replaceAll(',', '\\,')
        .replaceAll(';', '\\;');
}

function calendarTimestamp(date) {
    return new Date(date)
        .toISOString()
        .replace(/[-:]/g, '')
        .replace(/\.\d{3}/, '');
}

function downloadCalendarEvent() {
    const endAt = new Date(new Date(publicEvent.startAt).getTime() + publicEvent.duration * 60000);
    const calendar = [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        'PRODID:-//MiroTalk//Events//EN',
        'BEGIN:VEVENT',
        `UID:${publicEvent.slug}@mirotalk`,
        `DTSTAMP:${calendarTimestamp(new Date())}`,
        `DTSTART:${calendarTimestamp(publicEvent.startAt)}`,
        `DTEND:${calendarTimestamp(endAt)}`,
        `SUMMARY:${escapeCalendarText(publicEvent.title)}`,
        `DESCRIPTION:${escapeCalendarText(`${publicEvent.description || ''}\n${t('common.joinLink', { url: publicEvent.roomUrl })}`)}`,
        `LOCATION:${escapeCalendarText(publicEvent.roomUrl)}`,
        `URL:${escapeCalendarText(publicEventUrl())}`,
        'END:VEVENT',
        'END:VCALENDAR',
    ].join('\r\n');
    const url = URL.createObjectURL(new Blob([calendar], { type: 'text/calendar;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `${publicEvent.slug}.ics`;
    link.click();
    URL.revokeObjectURL(url);
}

function hasEnded() {
    return new Date(publicEvent.startAt).getTime() + publicEvent.duration * 60000 <= Date.now();
}

function showNotice(icon, title, text = '') {
    document.querySelector('#event-notice > i').className = `uil ${icon}`;
    document.getElementById('event-notice-title').textContent = title;
    const description = document.getElementById('event-notice-text');
    if (typeof text === 'string') description.textContent = text;
    else description.replaceChildren(...text.childNodes);
    document.getElementById('event-notice').hidden = false;
}

// The control just used is gone: moving the focus here shows, and reads out, the result.
function focusNotice() {
    document.getElementById('event-notice').focus();
}

function showJoinActions(visible) {
    document.getElementById('event-join').hidden = !visible;
    document.getElementById('event-calendar').hidden = !visible;
    document.getElementById('event-actions').classList.toggle('is-share-only', !visible);
    // On its own the share button shows its label, so the tooltip would repeat it.
    document.getElementById('event-share').dataset.tippyContent = visible ? t('event.copyEventLink') : '';
}

// Public page of an event with registration: the form, or why it is closed.
function showRegistration({ full, seatsLeft, questions }) {
    showJoinActions(false);
    const ended = hasEnded();
    document.getElementById('event-register').hidden = ended || full;
    if (ended) return showNotice('uil-calendar-slash', t('event.thisEventHasEnded'));
    if (full) return showNotice('uil-users-alt', t('event.thisEventIsFull'));
    renderGuestQuestions(document.getElementById('register-questions'), questions);
    const seats = document.getElementById('event-seats');
    seats.hidden = seatsLeft === null;
    if (seatsLeft !== null) seats.textContent = t('event.seatsLeft', { count: seatsLeft });
}

// Page of one registration, opened from the email.
function showOwnRegistration(status) {
    const confirmed = status === 'confirmed';
    const ended = hasEnded();
    showJoinActions(confirmed && !ended);
    document.getElementById('event-cancel-registration').hidden = !confirmed || ended;
    document.getElementById('event-cancel-confirm').hidden = true;
    if (ended) return showNotice('uil-calendar-slash', t('event.thisEventHasEnded'));
    if (confirmed) return showNotice('uil-check-circle', t('event.youreRegistered'), t('event.manageYourSeat'));
    showNotice('uil-times-circle', t('event.registrationCanceled'), t('event.seatReleased'));
    const again = document.getElementById('event-register-again');
    again.href = publicEventUrl();
    again.hidden = false;
}

async function fetchEvent() {
    if (registrationToken) {
        const { data } = await axios.get(`${eventsApiPath}/registration/${encodeURIComponent(registrationToken)}`);
        return { event: data.event, show: () => showOwnRegistration(data.status) };
    }
    const slug = decodeURIComponent(window.location.pathname.split('/').filter(Boolean).at(-1) || '');
    const { data } = await axios.get(`${eventsApiPath}/public/${encodeURIComponent(slug)}`);
    return { event: data, show: () => data.registration?.enabled && showRegistration(data.registration) };
}

async function loadPublicEvent() {
    try {
        const { event, show } = await fetchEvent();
        publicEvent = event;
        const organizer = publicEvent.organizer || t('event.mirotalkHost');
        const initials = organizer
            .split(/\s+/)
            .slice(0, 2)
            .map((part) => part[0])
            .join('')
            .toUpperCase();
        const start = new Date(publicEvent.startAt);
        document.getElementById('event-avatar').textContent = initials;
        document.getElementById('event-organizer').textContent = t('event.hostedByOrganizer', { organizer });
        document.getElementById('event-title').textContent = publicEvent.title;
        document.getElementById('event-description').textContent = publicEvent.description;
        document.getElementById('event-description').hidden = !publicEvent.description;
        if (publicEvent.imageUrl) {
            const media = document.getElementById('event-media');
            const image = document.getElementById('event-image');
            image.alt = t('event.titleEventImage', { title: publicEvent.title });
            image.addEventListener('load', () => (media.hidden = false), { once: true });
            image.addEventListener('error', () => (media.hidden = true), { once: true });
            image.src = publicEvent.imageUrl;
        }
        document.getElementById('event-date').textContent = new Intl.DateTimeFormat(getLocale(), {
            weekday: 'long',
            month: 'long',
            day: 'numeric',
            year: 'numeric',
        }).format(start);
        document.getElementById('event-time').textContent = new Intl.DateTimeFormat(getLocale(), {
            hour: 'numeric',
            minute: '2-digit',
            timeZoneName: 'short',
        }).format(start);
        document.getElementById('event-duration').textContent = t('common.minutes', { count: publicEvent.duration });
        document.getElementById('event-timezone').textContent = t('event.organizerTimezoneTimezone', {
            timezone: publicEvent.timezone.replaceAll('_', ' '),
        });
        document.getElementById('event-service').textContent = t('event.roomTypeVideoRoom', {
            roomType: publicEvent.roomType,
        });
        document.getElementById('event-join').href = publicEvent.roomUrl;
        document.title = `${publicEvent.title} | MiroTalk`;
        show();
        document.getElementById('event-loading').hidden = true;
        document.getElementById('event-shell').hidden = false;
    } catch (error) {
        const invalidLink = registrationToken && error.response?.status === 404;
        showEventError(
            invalidLink
                ? t('event.registrationLinkInvalid')
                : tServer(error.response?.data?.message) || t('event.thisEventCouldNotBeLoaded')
        );
    }
}

function setError(id, message = '') {
    const element = document.getElementById(id);
    element.textContent = message;
    element.hidden = !message;
}

document.getElementById('event-register').addEventListener('submit', async (submitEvent) => {
    submitEvent.preventDefault();
    const button = document.getElementById('register-submit');
    const email = document.getElementById('register-email').value.trim();
    const buttonHtml = button.innerHTML;
    setError('register-error');
    button.disabled = true;
    button.innerHTML = `<i class="uil uil-spinner-alt spin"></i> ${t('event.registering')}`;
    try {
        await axios.post(`${eventsApiPath}/public/${encodeURIComponent(publicEvent.slug)}/register`, {
            name: document.getElementById('register-name').value,
            email,
            answers: readGuestAnswers(document.getElementById('register-questions')),
        });
        document.getElementById('event-register').hidden = true;
        const address = document.createElement('strong');
        address.textContent = email;
        const text = document.createElement('p');
        setRichText(text, t('event.joinLinkSentTo'), [address]);
        showNotice('uil-envelope-check', t('event.checkYourEmail'), text);
        focusNotice();
    } catch (error) {
        setError('register-error', tServer(error.response?.data?.message) || t('event.unableToRegister'));
    } finally {
        button.disabled = false;
        button.innerHTML = buttonHtml;
    }
});

function askToCancel(asking) {
    setError('event-cancel-error');
    document.getElementById('event-cancel-registration').hidden = asking;
    document.getElementById('event-cancel-confirm').hidden = !asking;
    document.getElementById(asking ? 'event-cancel-keep' : 'event-cancel-registration').focus();
}

document.getElementById('event-cancel-registration').addEventListener('click', () => askToCancel(true));
document.getElementById('event-cancel-keep').addEventListener('click', () => askToCancel(false));
document.getElementById('event-cancel-submit').addEventListener('click', async ({ currentTarget: button }) => {
    setError('event-cancel-error');
    button.disabled = true;
    try {
        await axios.post(`${eventsApiPath}/registration/${encodeURIComponent(registrationToken)}/cancel`);
        showOwnRegistration('canceled');
        focusNotice();
    } catch (error) {
        setError('event-cancel-error', tServer(error.response?.data?.message) || t('event.unableToCancelRegistration'));
    } finally {
        button.disabled = false;
    }
});

document.getElementById('event-calendar').addEventListener('click', downloadCalendarEvent);
document.getElementById('event-share').addEventListener('click', async () => {
    try {
        await navigator.clipboard.writeText(publicEventUrl());
        document.getElementById('event-copy-status').textContent = t('common.eventLinkCopied');
    } catch (_) {
        document.getElementById('event-copy-status').textContent = t('event.copyTheUrlFromYourBrowser');
    }
});

loadPublicEvent();
