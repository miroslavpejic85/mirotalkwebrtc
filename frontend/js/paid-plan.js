'use strict';

// Paid features in SaaS mode: whether the user has a plan, and the popup shown when a feature needs one.
// The server has the last word (requirePaidSubscription), so while the plan is unknown (still loading, or
// the request failed) nothing is blocked here: a paying user must never be asked to upgrade.

let planStatus = 'unknown'; // 'unknown', 'active' or 'inactive'
let planBilling = null;
let planRequest = null;

// Built when the popup opens: some benefits depend on the server settings.
const PAID_FEATURES = {
    booking: () => ({
        icon: 'uil-calendar-alt',
        title: t('client.bookingPage'),
        benefits: [
            t('client.acceptReservationsCreateMeetingRoomsAnd'),
            t('client.guestsSeeOpenTimesInTheir'),
            t('client.eachTypeHasItsOwnLink'),
        ],
    }),
    events: () => ({
        icon: 'uil-ticket',
        title: t('client.events'),
        benefits: [
            t('client.publishEventPagesAndConnectThem'),
            ...(config.EMAIL_INVITATION?.serverSide ? [t('plan.eventsRegistration'), t('plan.eventsAttendees')] : []),
        ],
    }),
    webhooks: () => ({
        icon: 'uil-link',
        title: t('webhooks.webhooks'),
        benefits: [t('webhooks.intro'), t('plan.webhooksRetries')],
    }),
    calendarSync: () => ({
        icon: 'uil-sync',
        title: t('client.calendarSync'),
        benefits: [t('client.hideBusyTimesFromYourCalendar')],
    }),
    roomCalendar: () => ({
        icon: 'uil-calendar-alt',
        title: t('plan.roomCalendar'),
        benefits: [t('plan.roomCalendarBenefit')],
    }),
    invitations: () => ({
        icon: 'uil-envelope-send',
        title: t('client.sendInvitations'),
        benefits: [
            t('plan.invitationsMany'),
            ...(config.EMAIL_INVITATION?.reminders ? [t('plan.invitationsReminder')] : []),
            ...(config.EMAIL_INVITATION?.recurring ? [t('plan.invitationsWeekly')] : []),
        ],
    }),
};

// Never rejects: when the request fails the plan stays as it was.
function loadPaidPlan() {
    if (!config.SAAS?.enabled || user.role === 'admin') {
        planStatus = 'active';
        return Promise.resolve();
    }
    planRequest ??= getBilling()
        .then((billing) => {
            planBilling = billing;
            planStatus = billing?.active ? 'active' : 'inactive';
            document.getElementById('webhooks-premium-badge').hidden = planStatus === 'active';
        })
        .catch((error) => console.warn('[API] - BILLING unavailable', error?.message))
        .finally(() => {
            planRequest = null;
        });
    return planRequest;
}

async function hasPaidPlanAccess() {
    if (planStatus !== 'active') await loadPaidPlan();
    return planStatus !== 'inactive';
}

// Shows what the feature offers and returns false when the user has no plan.
function requirePaidPlan(feature) {
    if (planStatus === 'inactive') {
        showPaidPlanPopup(feature);
        return false;
    }
    if (planStatus === 'unknown') loadPaidPlan();
    return true;
}

// For a request refused by the server, such as when the plan ended with the page open.
// Returns false when the error is about something else.
function handlePaidPlanError(error, feature) {
    if (error.response?.data?.code !== 'SUBSCRIPTION_REQUIRED') return false;
    loadPaidPlan().then(() => {
        planStatus = 'inactive';
        showPaidPlanPopup(feature);
    });
    return true;
}

// The shortest way to a plan for this user.
function paidPlanNextStep() {
    if (planBilling?.accessExempt === 'demo') {
        return {
            hint: t('plan.demoHint'),
            label: `<i class="uil uil-user-plus"></i> ${t('client.createMyAccount')}`,
            url: '/?signup=1',
            offerPlans: true,
        };
    }
    if (['monthly', 'yearly'].includes(planBilling?.subscriptionType)) {
        return {
            hint: t('plan.inactiveHint'),
            label: `<i class="uil uil-sync"></i> ${t('plan.renewPlan')}`,
            url: `/pricing?plan=${planBilling.subscriptionType}`,
        };
    }
    return { label: `<i class="uil uil-tag-alt"></i> ${t('client.viewPlans2')}`, url: '/pricing' };
}

async function showPaidPlanPopup(feature) {
    const { icon, title, benefits } = PAID_FEATURES[feature]();
    const { hint, label, url, offerPlans } = paidPlanNextStep();
    const result = await Swal.fire({
        position: 'top',
        title,
        html: `<div class="plan-popup">
            <span class="premium-badge"><i class="uil ${icon}" aria-hidden="true"></i> ${t('client.premium')}</span>
            <ul>${benefits.map((benefit) => `<li><i class="uil uil-check" aria-hidden="true"></i><span>${benefit}</span></li>`).join('')}</ul>
            <p>${hint || t('plan.includedInEveryPlan')}</p>
        </div>`,
        showCancelButton: true,
        showDenyButton: !!offerPlans,
        reverseButtons: true,
        confirmButtonText: label,
        denyButtonText: t('client.viewPlans2'),
        cancelButtonText: t('client.close'),
        showClass: { popup: 'animate__animated animate__fadeInDown' },
        hideClass: { popup: 'animate__animated animate__fadeOutUp' },
    });
    if (result.isConfirmed) openURL(url);
    else if (result.isDenied) openURL('/pricing');
}

// The button of the notices above Availability and Events.
function renderPaidPlanButton(id) {
    document.getElementById(id).innerHTML = paidPlanNextStep().label;
}

['booking-view-plans', 'events-view-plans'].forEach((id) => {
    document.getElementById(id).addEventListener('click', () => openURL(paidPlanNextStep().url));
});
