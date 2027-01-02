'use strict';

// Settings > Webhooks: addresses that receive the bookings and event registrations of the host.

const webhookEventLabels = {
    'booking.created': t('webhooks.bookingCreated'),
    'booking.rescheduled': t('webhooks.bookingRescheduled'),
    'booking.canceled': t('common.bookingCanceled'),
    'registration.created': t('webhooks.registrationCreated'),
    'registration.canceled': t('event.registrationCanceled'),
};
const WEBHOOKS_GUIDE_URL = 'https://docs.mirotalk.com/mirotalk-web/webhooks/';
const WEBHOOK_RETRY_DELAYS_MINUTES = [1, 5, 30, 120, 360];

const webhookDialog = {
    position: 'top',
    width: 620,
    showCancelButton: true,
    reverseButtons: true,
};

function webhookErrorMessage(error, fallback) {
    return tServer(error.response?.data?.message) || fallback;
}

// Without a paid plan, webhooks added before can still be seen and deleted.
function requireWebhookPlan() {
    return requirePaidPlan(t('webhooks.requiresPaidPlan'));
}

function sentenceCase(text) {
    if (!text) return '';
    return text.charAt(0).toUpperCase() + text.slice(1);
}

function webhookDateLabel(value) {
    return new Intl.DateTimeFormat(getLocale(), { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
}

function webhookRetryPlanLabel() {
    return WEBHOOK_RETRY_DELAYS_MINUTES.map((minutes) =>
        minutes % 60 === 0
            ? t('common.hoursAbbr', { value: minutes / 60 })
            : t('common.minutesAbbr', { value: minutes })
    ).join(' → ');
}

function webhookStatusHtml(webhook) {
    if (!webhook.enabled) return '';
    if (!webhook.lastAttemptAt) return `<span>${t('webhooks.nothingSentYet')}</span>`;
    const date = webhookDateLabel(webhook.lastAttemptAt);
    return webhook.lastError
        ? `<span class="webhook-error"><i class="uil uil-exclamation-triangle"></i> ${escapeHtml(t('webhooks.lastFailed', { date, error: tServer(webhook.lastError) }))}</span>`
        : `<span class="webhook-delivered"><i class="uil uil-check"></i> ${escapeHtml(t('webhooks.lastDelivered', { date }))}</span>`;
}

function webhookPendingSummaryHtml(webhook) {
    const pending = webhook.pending || {};
    if (!webhook.enabled || !pending.queued) return '';
    const state = pending.attempts > 0 ? 'retrying' : 'queued';
    const heading = `${t('client.delivery')}: ${sentenceCase(t(`client.status.${state}`))}`;
    const details = [];
    if (pending.nextAttemptAt)
        details.push(t('client.nextOccurrence', { date: webhookDateLabel(pending.nextAttemptAt) }));
    if (pending.attempts > 0) details.push(t('client.attemptCount', { count: pending.attempts }));
    return `<div class="webhook-pending">
        <span class="webhook-pending-title">${escapeHtml(heading)}</span>
        ${details.length ? `<small>${escapeHtml(details.join(' · '))}</small>` : ''}
        <small>${escapeHtml(`${tServer('Delivery interrupted; retrying')}: ${webhookRetryPlanLabel()}`)}</small>
    </div>`;
}

function webhookHistoryHtml(webhook) {
    const history = Array.isArray(webhook.history)
        ? webhook.history.filter((item) => item && item.attemptedAt && typeof item.event === 'string')
        : [];
    if (!history.length) return '';
    const rows = [...history]
        .slice(-6)
        .reverse()
        .map((item) => {
            const delivered = !item.error;
            const status = delivered ? t('common.success') : t('client.failed');
            const details = delivered
                ? webhookDateLabel(item.attemptedAt)
                : `${webhookDateLabel(item.attemptedAt)} · ${tServer(item.error)}`;
            return `<li class="webhook-history-item ${delivered ? 'is-ok' : 'is-error'}">
                <span><strong>${escapeHtml(webhookEventLabels[item.event] || item.event)}</strong><small>${escapeHtml(details)}</small></span>
                <em>${escapeHtml(status)}</em>
            </li>`;
        })
        .join('');
    return `<details class="webhook-history">
        <summary>${escapeHtml(t('client.deliveryHistoryValue', { value: history.length }))}</summary>
        <ul>${rows}</ul>
    </details>`;
}

function webhookListHtml(webhooks) {
    const items = webhooks
        .map((webhook) => {
            const events = webhook.events.map((event) => webhookEventLabels[event]).join(' · ');
            return `<article class="webhook-card" data-webhook-id="${escapeHtml(webhook.id)}" aria-label="${escapeHtml(webhook.url)}">
                <div class="webhook-card-top"><strong>${escapeHtml(webhook.url)}</strong>${webhook.enabled ? '' : `<span class="event-status is-draft">${t('webhooks.paused')}</span>`}</div>
                <span>${escapeHtml(events)}</span>
                <div class="webhook-status" role="status">${webhookStatusHtml(webhook)}</div>
                <div class="webhook-pending-wrap">${webhookPendingSummaryHtml(webhook)}</div>
                <div class="webhook-history-wrap">${webhookHistoryHtml(webhook)}</div>
                <div class="webhook-actions">
                    <button type="button" class="booking-action" data-action="test" ${webhook.enabled ? '' : 'disabled'}><i class="uil uil-message"></i> ${t('webhooks.sendTest')}</button>
                    <button type="button" class="booking-action" data-action="edit"><i class="uil uil-pen"></i> ${t('manage.edit')}</button>
                    <button type="button" class="booking-action booking-delete" data-action="delete" aria-label="${t('webhooks.deleteWebhook')}" title="${t('webhooks.deleteWebhook')}"><i class="uil uil-trash-alt"></i></button>
                </div>
            </article>`;
        })
        .join('');
    return `<div class="webhooks">
        <p>${t('webhooks.intro')} <a href="${WEBHOOKS_GUIDE_URL}" target="_blank" rel="noopener">${t('webhooks.howItWorks')}</a></p>
        ${items || `<div class="inv-history-empty"><i class="uil uil-link"></i><span>${t('webhooks.noWebhooksYet')}</span></div>`}
    </div>`;
}

async function testWebhook(webhook, button) {
    const buttonHtml = button.innerHTML;
    Swal.resetValidationMessage();
    button.disabled = true;
    button.innerHTML = `<i class="uil uil-spinner-alt booking-spin"></i> ${t('common.sending')}`;
    let result;
    try {
        result = await webhookTest(webhook.id);
    } catch (error) {
        button.disabled = false;
        button.innerHTML = buttonHtml;
        return Swal.showValidationMessage(webhookErrorMessage(error, t('webhooks.unableToSend')));
    }
    Object.assign(webhook, {
        lastAttemptAt: new Date(),
        lastError: result.error || '',
        history: [
            ...(webhook.history || []),
            { attemptedAt: new Date(), event: 'test', error: result.error || '' },
        ].slice(-10),
    });
    const card = button.closest('.webhook-card');
    card.querySelector('.webhook-status').innerHTML = webhookStatusHtml(webhook);
    card.querySelector('.webhook-history-wrap').innerHTML = webhookHistoryHtml(webhook);
    button.disabled = false;
    button.innerHTML = buttonHtml;
    // A disabled button loses the focus: give it back unless the host moved on.
    if (document.activeElement === document.body || document.activeElement === Swal.getPopup()) button.focus();
}

async function openWebhooks() {
    let webhooks;
    try {
        webhooks = await webhookList();
    } catch (error) {
        const isDemo = error.response?.data?.code === 'DEMO_ACCOUNT';
        // Same popup as the other paid features. Without SaaS mode there are no plans: the message is shown instead.
        if (isDemo && !requireWebhookPlan()) return;
        return popupMessage(isDemo ? 'warning' : 'error', webhookErrorMessage(error, t('webhooks.unableToLoad')));
    }
    if (!webhooks.length && !requireWebhookPlan()) return;
    const result = await Swal.fire({
        ...webhookDialog,
        title: t('webhooks.webhooks'),
        html: webhookListHtml(webhooks),
        confirmButtonText: `<i class="uil uil-plus"></i> ${t('webhooks.addWebhook')}`,
        cancelButtonText: t('client.close'),
        didOpen: (popup) => {
            popup.querySelector('.webhooks').addEventListener('click', (event) => {
                const button = event.target.closest('button[data-action]');
                if (!button) return;
                const { webhookId } = button.closest('.webhook-card').dataset;
                const webhook = webhooks.find((item) => item.id === webhookId);
                if (button.dataset.action === 'delete') return confirmDeleteWebhook(webhook);
                if (!requireWebhookPlan()) return;
                if (button.dataset.action === 'test') testWebhook(webhook, button);
                else openWebhookForm(webhook);
            });
        },
    });
    if (result.isConfirmed && requireWebhookPlan()) openWebhookForm();
}

async function openWebhookForm(webhook) {
    const selected = webhook?.events || Object.keys(webhookEventLabels);
    const switchHtml = (input, label) => `<label class="availability-publish event-publish-field full-width">
            <input type="checkbox" role="switch" ${input} />
            <span class="availability-switch" aria-hidden="true"></span>
            <span>${label}</span>
        </label>`;
    const result = await Swal.fire({
        ...webhookDialog,
        title: webhook ? t('webhooks.editWebhook') : t('webhooks.addWebhook'),
        html: `<form class="event-type-form availability-grid">
            <label>${t('webhooks.address')}<input id="webhook-url" type="url" maxlength="2048" placeholder="https://hooks.example.com/..." value="${escapeHtml(webhook?.url)}" /></label>
            <fieldset class="webhook-events">
                <legend>${t('webhooks.sendWhen')}</legend>
                ${Object.entries(webhookEventLabels)
                    .map(([event, label]) =>
                        switchHtml(
                            `name="webhook-event" value="${event}" ${selected.includes(event) ? 'checked' : ''}`,
                            label
                        )
                    )
                    .join('')}
            </fieldset>
            ${
                webhook
                    ? `${switchHtml(`id="webhook-enabled" ${webhook.enabled ? 'checked' : ''}`, t('webhooks.active'))}
                       <div class="webhook-secret"><button type="button" id="webhook-copy-secret" class="availability-secondary"><i class="uil uil-copy"></i> ${t('webhooks.copySecret')}</button><small role="status">${t('webhooks.secretHint')}</small></div>`
                    : ''
            }
        </form>`,
        confirmButtonText: `<i class="uil uil-check"></i> ${t('common.save')}`,
        cancelButtonText: t('common.cancel'),
        showLoaderOnConfirm: true,
        didOpen: (popup) => {
            popup.querySelector('form').addEventListener('submit', (event) => {
                event.preventDefault();
                Swal.clickConfirm();
            });
            document.getElementById('webhook-url').focus();
            document.getElementById('webhook-copy-secret')?.addEventListener('click', async ({ currentTarget }) => {
                try {
                    await navigator.clipboard.writeText((await webhookSecret(webhook.id)).secret);
                    currentTarget.nextElementSibling.textContent = t('webhooks.secretCopied');
                } catch (error) {
                    Swal.showValidationMessage(webhookErrorMessage(error, t('webhooks.unableToCopySecret')));
                }
            });
        },
        preConfirm: async () => {
            const data = {
                url: document.getElementById('webhook-url').value.trim(),
                events: [...document.querySelectorAll('input[name="webhook-event"]:checked')].map(({ value }) => value),
            };
            if (webhook) data.enabled = document.getElementById('webhook-enabled').checked;
            try {
                return webhook ? await webhookUpdate(webhook.id, data) : await webhookCreate(data);
            } catch (error) {
                Swal.showValidationMessage(webhookErrorMessage(error, t('webhooks.unableToSave')));
                return false;
            }
        },
    });
    if (result.isConfirmed) popupMessage('toast', t('webhooks.webhookSaved'));
    openWebhooks();
}

async function confirmDeleteWebhook(webhook) {
    const result = await Swal.fire({
        position: 'top',
        icon: 'warning',
        title: t('webhooks.deleteWebhook'),
        text: t('webhooks.deleteWebhookText', { url: webhook.url }),
        showCancelButton: true,
        focusCancel: true,
        reverseButtons: true,
        customClass: { confirmButton: 'swal-action-danger' },
        confirmButtonText: `<i class="uil uil-trash-alt"></i> ${t('common.delete')}`,
        cancelButtonText: t('common.cancel'),
    });
    if (result.isConfirmed) {
        try {
            await webhookDelete(webhook.id);
            popupMessage('toast', t('webhooks.webhookDeleted'));
        } catch (error) {
            return popupMessage('error', webhookErrorMessage(error, t('webhooks.unableToDelete')));
        }
    }
    openWebhooks();
}

document.getElementById('settings-webhooks').addEventListener('click', openWebhooks);
