'use strict';

const CONFIRMATION_PLAN_NAMES = {
    monthly: t('common.monthly'),
    yearly: t('common.annual'),
    lifetime: t('common.lifetime'),
};
const ONBOARDING_CHECKLIST_SESSION_KEY = 'onboardingChecklistPending';

document.addEventListener('DOMContentLoaded', () => {
    const params = new URLSearchParams(window.location.search);
    const status = params.get('status');
    const plan = CONFIRMATION_PLAN_NAMES[params.get('plan')] ? params.get('plan') : null;

    const statusMap = {
        success: 'statusSuccess',
        already: 'statusAlready',
        expired: 'statusExpired',
        invalid: 'statusInvalid',
        error: 'statusError',
    };

    const elementId = statusMap[status] || statusMap.error;
    window.trackEvent?.('email-confirmation', { status: statusMap[status] ? status : 'error', plan: plan || 'none' });
    const element = document.getElementById(elementId);
    if (element) element.style.display = 'flex';

    // SaaS accounts without a plan cannot open the workspace yet: send them straight to pricing.
    if (params.get('next') === 'plan') {
        document.getElementById('confirmationContinue').setAttribute('href', '/pricing');
        document.getElementById('confirmationContinueLabel').textContent = t('auth.chooseYourPlan');
        document.getElementById('confirmationDesc').textContent = t('auth.youAreSignedInChooseA');
    }

    // Carry the plan chosen before sign-up to the next step, even when confirming on another device.
    if (plan) {
        document.querySelectorAll('[data-plan-link]').forEach((link) => {
            const url = new URL(link.getAttribute('href'), window.location.origin);
            url.searchParams.set('plan', plan);
            link.setAttribute('href', `${url.pathname}${url.search}`);
        });
        const continueLabel = document.getElementById('confirmationContinueLabel');
        if (continueLabel)
            continueLabel.textContent = t('auth.continueWithThePlanPlan', { plan: CONFIRMATION_PLAN_NAMES[plan] });
    }

    // Signed in now, so a plan remembered by the home page is no longer needed.
    if (status === 'success') {
        try {
            window.localStorage.removeItem('pendingPlan');
            window.sessionStorage.setItem(ONBOARDING_CHECKLIST_SESSION_KEY, '1');
        } catch {}
    }
});
