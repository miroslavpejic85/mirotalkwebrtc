'use strict';

function initCursorLight() {
    const supportsPointerLight = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!supportsPointerLight || prefersReducedMotion) return;

    const light = document.createElement('div');
    light.className = 'cursor-light pricing-cursor-light';
    light.setAttribute('aria-hidden', 'true');
    document.body.prepend(light);

    document.addEventListener(
        'pointermove',
        (event) => {
            light.style.setProperty('--cursor-light-x', `${event.clientX}px`);
            light.style.setProperty('--cursor-light-y', `${event.clientY}px`);
            light.classList.add('is-visible');
        },
        { passive: true }
    );
    document.documentElement.addEventListener('mouseleave', () => light.classList.remove('is-visible'));
}

initCursorLight();

let currentBilling = null;
let activationSessionId = null;
let requestedPlan = null;
let pricingPromo = null;
let stripePlans = null;

const PRICING_PLANS = ['monthly', 'yearly', 'lifetime'];

function loadPricingAppConfig(config) {
    if (config?.app?.Name) {
        document.querySelectorAll('[data-app-name]').forEach((element) => {
            element.textContent = config.app.Name;
        });
    }

    pricingPromo = config?.saas?.promo || null;
    renderPromoPrices();
}

// Regular prices are display-only config values. Only show them (and the promo badge)
// when they are actually higher than the live Stripe price, so a "save" claim is never false.
function renderPromoPrices() {
    const promoText = pricingPromo?.text?.trim();
    const promoActive = pricingPromo?.active === true && Boolean(promoText);
    let hasRegularPrices = false;
    let hasDiscount = false;

    PRICING_PLANS.forEach((plan) => {
        const element = document.getElementById(`${plan}RegularPrice`);
        const regularAmount = promoActive ? parsePriceAmount(pricingPromo?.regularPrices?.[plan]) : null;
        const price = stripePlans?.[plan];
        const amount = price ? getPriceAmount(price) : null;
        const isDiscounted = regularAmount !== null && amount !== null && regularAmount > amount;
        if (regularAmount !== null) hasRegularPrices = true;
        if (isDiscounted) hasDiscount = true;
        element.textContent = isDiscounted ? formatCurrencyAmount(regularAmount, price.currency) : '';
        element.classList.toggle('hidden', !isDiscounted);
    });

    const showPromo = promoActive && (!hasRegularPrices || hasDiscount);
    document.getElementById('pricingPromoText').textContent = showPromo ? promoText : '';
    document.getElementById('pricingPromo').classList.toggle('hidden', !showPromo);
}

function parsePriceAmount(value) {
    if (typeof value !== 'string') return null;
    let digits = value.replace(/[^\d.,]/g, '');
    if (!/\d/.test(digits)) return null;
    const separatorIndex = Math.max(digits.lastIndexOf('.'), digits.lastIndexOf(','));
    // A trailing group of exactly three digits is a thousands separator ($1,299); otherwise decimal (€79,50).
    if (separatorIndex !== -1 && digits.length - separatorIndex - 1 !== 3) {
        digits = `${digits.slice(0, separatorIndex).replace(/[.,]/g, '')}.${digits.slice(separatorIndex + 1)}`;
    } else {
        digits = digits.replace(/[.,]/g, '');
    }
    const amount = Number(digits);
    return Number.isFinite(amount) ? amount : null;
}

document.addEventListener('DOMContentLoaded', () => {
    const params = new URLSearchParams(window.location.search);
    const status = params.get('status');
    const sessionId = params.get('session_id');
    requestedPlan = ['monthly', 'yearly', 'lifetime'].includes(params.get('plan')) ? params.get('plan') : null;

    const cachedConfig = sessionStorage.getItem('appConfig');
    getAppConfig()
        .then((config) => {
            sessionStorage.setItem('appConfig', JSON.stringify(config));
            loadPricingAppConfig(config);
        })
        .catch(() => {
            if (cachedConfig) loadPricingAppConfig(JSON.parse(cachedConfig));
        });

    if (status === 'success') {
        // The Stripe webhook activates the subscription asynchronously, so verify
        // the checkout session server-side (fallback) and poll the billing status
        // before sending the user to the dashboard. This avoids bouncing back to
        // /pricing if the webhook hasn't landed yet.
        waitForActivationThenRedirect(sessionId);
    } else if (status === 'cancel') {
        window.trackEvent?.('checkout-canceled', { plan: requestedPlan || 'none' });
        showPricingNotice(t('pricing.noPaymentWasMade'), t('pricing.yourCheckoutWasCanceledYourPlan'));
        window.history.replaceState({}, document.title, requestedPlan ? `/pricing?plan=${requestedPlan}` : '/pricing');
    }

    if (requestedPlan) {
        if (status !== 'cancel') {
            showPricingNotice(
                t('pricing.almostThere'),
                t('pricing.continueWithThePlanPlanTo', { plan: formatPlanName(requestedPlan) })
            );
        }
        highlightPlan(requestedPlan);
    }

    getStripePlans()
        .then((plans) => {
            stripePlans = plans;
            document.getElementById('monthlyPrice').textContent = formatStripePrice(plans.monthly);
            document.getElementById('yearlyPrice').textContent = formatStripePrice(plans.yearly);
            document.getElementById('lifetimePrice').textContent = formatStripePrice(plans.lifetime);
            renderPromoPrices();
            renderAnnualSaving();
        })
        .catch(() => {
            stripePlans = null;
            renderPromoPrices();
            document.getElementById('monthlyPrice').textContent = t('common.unavailable');
            document.getElementById('yearlyPrice').textContent = t('common.unavailable');
            document.getElementById('lifetimePrice').textContent = t('common.unavailable');
            document.getElementById('subscribeMonthly').disabled = true;
            document.getElementById('subscribeYearly').disabled = true;
            document.getElementById('buyLifetime').disabled = true;
            document.getElementById('monthlyNote').textContent = t('pricing.priceIsTemporarilyUnavailable');
            document.getElementById('yearlyNote').textContent = t('pricing.priceIsTemporarilyUnavailable');
            document.getElementById('lifetimeNote').textContent = t('pricing.priceIsTemporarilyUnavailable');
        });

    loadPricingBilling({ trackView: true });

    const subscribeMonthly = document.getElementById('subscribeMonthly');
    const subscribeYearly = document.getElementById('subscribeYearly');
    const buyLifetime = document.getElementById('buyLifetime');

    subscribeMonthly.addEventListener('click', () => startCheckout('monthly', subscribeMonthly));
    subscribeYearly.addEventListener('click', () => startCheckout('yearly', subscribeYearly));
    buyLifetime.addEventListener('click', () => startCheckout('lifetime', buyLifetime));
    document.getElementById('pricingManageBilling').addEventListener('click', openBillingPortal);
    const deleteAccount = document.getElementById('pricingDeleteAccount');
    deleteAccount.addEventListener('click', () => deleteMyAccount(deleteAccount));
    document.getElementById('pricingLogoutLink').addEventListener('click', clearStoredSession);
    document.getElementById('retryActivation').addEventListener('click', () => {
        waitForActivationThenRedirect(activationSessionId);
    });
});

function getPriceAmount(price) {
    const fractionDigits = new Intl.NumberFormat('en-US', {
        style: 'currency',
        currency: price.currency.toUpperCase(),
    }).resolvedOptions().maximumFractionDigits;
    return price.unitAmount / 10 ** fractionDigits;
}

function formatCurrencyAmount(amount, currency) {
    const currencyCode = currency.toUpperCase();
    const locale = currencyCode === 'USD' ? 'en-US' : getLocale();
    const options = { style: 'currency', currency: currencyCode };
    if (Number.isInteger(amount)) {
        options.minimumFractionDigits = 0;
        options.maximumFractionDigits = 0;
    }
    return new Intl.NumberFormat(locale, options).format(amount);
}

function formatStripePrice(price) {
    return formatCurrencyAmount(getPriceAmount(price), price.currency);
}

// Compare the live annual price with twelve monthly payments, e.g. "≈ $6.58/mo · save 27%".
function renderAnnualSaving() {
    const element = document.getElementById('yearlySaving');
    const monthly = stripePlans?.monthly;
    const yearly = stripePlans?.yearly;
    const comparable =
        monthly?.interval === 'month' &&
        yearly?.interval === 'year' &&
        monthly.currency?.toLowerCase() === yearly.currency?.toLowerCase() &&
        Number.isFinite(monthly.unitAmount) &&
        Number.isFinite(yearly.unitAmount) &&
        monthly.unitAmount > 0;
    const savingPercent = comparable ? Math.round((1 - yearly.unitAmount / (monthly.unitAmount * 12)) * 100) : 0;
    const showSaving = savingPercent >= 1;
    element.classList.toggle('is-saving', showSaving);
    if (!showSaving) {
        // Keep the line (and the card rows aligned) with the plain billing frequency.
        element.textContent = t('pricing.billedOnceAYear');
        return;
    }
    const perMonthMinorUnits = Math.round(yearly.unitAmount / 12);
    const perMonth = getPriceAmount({ unitAmount: perMonthMinorUnits, currency: yearly.currency });
    element.textContent = t('pricing.annualSaving', {
        price: formatCurrencyAmount(perMonth, yearly.currency),
        percent: savingPercent,
    });
}

function loadPricingBilling({ trackView = false } = {}) {
    const plan = requestedPlan || 'none';
    getBilling()
        .then((billing) => {
            currentBilling = billing;
            renderSignedInState(billing);
            renderPricingBilling(billing);
            if (trackView) {
                window.trackEvent?.('pricing-viewed', {
                    visitor: false,
                    plan,
                    hasActivePlan: billing?.active === true,
                });
            }
        })
        .catch(() => {
            currentBilling = null;
            if (trackView) window.trackEvent?.('pricing-viewed', { visitor: true, plan, hasActivePlan: false });
        });
}

// Billing only loads for authenticated users: swap the visitor CTAs for account actions.
function renderSignedInState(billing) {
    // Admin and demo accounts open the dashboard without a plan.
    const hasDashboardAccess = billing?.active === true || Boolean(billing?.accessExempt);
    ['pricingSignInLink', 'pricingSignUpLink'].forEach((id) => document.getElementById(id).classList.add('hidden'));
    document.getElementById('pricingLogoutLink').classList.remove('hidden');
    document.getElementById('pricingDashboardLink').classList.toggle('hidden', !hasDashboardAccess);
    document.getElementById('pricingFooter').classList.add('hidden');
    document.getElementById('pricingSteps').classList.toggle('hidden', hasDashboardAccess);

    const accountStep = document.getElementById('pricingStepAccount');
    accountStep.classList.add('is-done');
    accountStep.querySelector('span').innerHTML = '<i class="uil uil-check" aria-hidden="true"></i>';
    accountStep.querySelector('strong').textContent = t('pricing.accountCreated');

    userGetMe()
        .then((me) => {
            if (me?.username) {
                document.getElementById('pricingAccountLabel').textContent = t('pricing.signedInAsUsername', {
                    username: me.username,
                });
            }
        })
        .catch(() => {});
}

function renderPricingBilling(billing) {
    if (!billing) return;

    const status = document.getElementById('pricingAccountStatus');
    const plan = document.getElementById('pricingAccountPlan');
    const detail = document.getElementById('pricingAccountDetail');
    const manage = document.getElementById('pricingManageBilling');
    const monthlyButton = document.getElementById('subscribeMonthly');
    const yearlyButton = document.getElementById('subscribeYearly');
    const lifetimeButton = document.getElementById('buyLifetime');

    status.classList.remove('hidden');
    manage.classList.toggle('hidden', !billing.hasBillingAccount || !billing.subscriptionType);
    // Accounts with dashboard access delete themselves from Account settings.
    document
        .getElementById('pricingDeleteAccount')
        .classList.toggle('hidden', Boolean(billing.active || billing.accessExempt));

    if (billing.accessExempt && !billing.active) {
        const isAdmin = billing.accessExempt === 'admin';
        plan.textContent = isAdmin ? t('pricing.administratorAccess') : t('pricing.sharedDemoAccount');
        detail.textContent = isAdmin
            ? t('pricing.administratorsHaveFullAccessWithoutA')
            : t('pricing.theDemoIsFreeToExplore');
        return;
    }

    if (!billing.subscriptionType) {
        const selectedPlan = requestedPlan;
        plan.textContent = selectedPlan
            ? t('pricing.planPlanSelected', { plan: formatPlanName(selectedPlan) })
            : t('pricing.yourAccountIsReady');
        detail.textContent = selectedPlan
            ? t('pricing.continueBelowToOpenYourDashboard')
            : t('pricing.chooseAPlanBelowToOpen');
        if (selectedPlan) highlightPlan(selectedPlan);
        return;
    }

    if (billing.subscriptionType === 'lifetime' && billing.active) {
        plan.textContent = t('pricing.lifetimeAccessIsActive');
        detail.textContent = t('pricing.thereAreNoRecurringAccessCharges');
        monthlyButton.textContent = t('pricing.includedInLifetime');
        monthlyButton.disabled = true;
        yearlyButton.textContent = t('pricing.includedInLifetime');
        yearlyButton.disabled = true;
        lifetimeButton.textContent = t('common.currentPlan');
        lifetimeButton.disabled = true;
        return;
    }

    if (['monthly', 'yearly'].includes(billing.subscriptionType) && billing.active) {
        const isYearly = billing.subscriptionType === 'yearly';
        const planName = isYearly ? t('common.annual') : t('common.monthly');
        const endDate = billing.subscriptionExpiresAt
            ? new Date(billing.subscriptionExpiresAt).toLocaleDateString(getLocale())
            : '';
        plan.textContent = billing.subscriptionCancelAtPeriodEnd
            ? t('pricing.planAccessIsEnding', { plan: planName })
            : t('pricing.planPlanIsActive', { plan: planName });
        detail.textContent = billing.subscriptionCancelAtPeriodEnd
            ? t('pricing.accessContinuesUntilEndDate', { endDate })
            : t('pricing.nextRenewalEndDate', { endDate });
        const currentButton = isYearly ? yearlyButton : monthlyButton;
        const alternateButton = isYearly ? monthlyButton : yearlyButton;
        currentButton.textContent = t('common.currentPlan');
        currentButton.disabled = true;
        alternateButton.textContent = isYearly
            ? t('pricing.monthlyUnavailable')
            : billing.hasRecurringSubscription
              ? t('pricing.upgradeToAnnual')
              : t('pricing.annualUnavailable');
        alternateButton.disabled = isYearly || !billing.hasRecurringSubscription;
        lifetimeButton.textContent = t('pricing.upgradeToLifetime');
        document.getElementById('lifetimeNote').textContent = isYearly
            ? t('pricing.annualCanceledAfterLifetime')
            : t('pricing.monthlyCanceledAfterLifetime');
        return;
    }

    plan.textContent = t('common.noActivePlan');
    detail.textContent = t('pricing.chooseAPlanBelowToRestore');
}

function formatPlanName(plan) {
    if (plan === 'yearly') return t('common.annual');
    if (plan === 'lifetime') return t('common.lifetime');
    return t('common.monthly');
}

function highlightPlan(plan) {
    const buttons = {
        monthly: document.getElementById('subscribeMonthly'),
        yearly: document.getElementById('subscribeYearly'),
        lifetime: document.getElementById('buyLifetime'),
    };
    document.querySelectorAll('.pricing-card.is-selected-plan').forEach((card) => {
        card.classList.remove('is-selected-plan');
    });
    const button = buttons[plan];
    if (!button) return;
    button.closest('.pricing-card')?.classList.add('is-selected-plan');
    button.textContent = t('pricing.continueWithPlan', { plan: formatPlanName(plan) });
}

function showPricingNotice(title, message) {
    document.getElementById('pricingNoticeTitle').textContent = title;
    document.getElementById('pricingNoticeMessage').textContent = message;
    document.getElementById('pricingNotice').classList.remove('hidden');
}

function redirectToDashboard() {
    // Every caller has just activated or upgraded a plan: the dashboard shows a one-time welcome.
    window.sessionStorage.planWelcome = '1';
    const token = window.sessionStorage.userToken;
    window.location.href = token ? `/client/?token=${encodeURIComponent(token)}` : '/client';
}

function waitForActivationThenRedirect(sessionId) {
    activationSessionId = sessionId;
    // Clean the query string so a refresh does not re-trigger this flow.
    window.history.replaceState({}, document.title, '/pricing');
    setActivationState(t('pricing.activatingYourAccess'), t('pricing.weAreConfirmingYourPlanKeep'), true);

    // Server-side fallback: activate immediately from the checkout session so we
    // do not depend solely on the webhook (which may be delayed or unconfigured).
    const verify = sessionId ? stripeVerifySession(sessionId).catch(() => null) : Promise.resolve(null);

    verify.then((result) => {
        if (result && result.active) {
            redirectToDashboard();
            return;
        }
        pollBilling(redirectToDashboard);
    });
}

function setActivationState(title, message, loading) {
    document.querySelector('.pricing-main').classList.add('is-activating');
    document.getElementById('checkoutStatus').classList.remove('hidden');
    document.getElementById('checkoutStatusTitle').textContent = title;
    document.getElementById('checkoutStatusMessage').textContent = message;
    document.querySelector('.checkout-status-spinner').classList.toggle('hidden', !loading);
    document.getElementById('checkoutStatusActions').classList.toggle('hidden', loading);
}

function pollBilling(onDone) {
    const maxAttempts = 10;
    const delayMs = 1500;
    let attempts = 0;

    const poll = () => {
        attempts++;
        getBilling()
            .then((billing) => {
                if (billing && billing.active) {
                    onDone();
                    return;
                }
                if (attempts < maxAttempts) {
                    setTimeout(poll, delayMs);
                } else {
                    window.trackEvent?.('checkout-activation-delayed');
                    setActivationState(
                        t('pricing.activationIsTakingLongerThanExpected'),
                        t('pricing.yourPaymentIsSafeTryThe'),
                        false
                    );
                }
            })
            .catch(() => {
                if (attempts < maxAttempts) {
                    setTimeout(poll, delayMs);
                } else {
                    setActivationState(
                        t('pricing.weCouldNotConfirmYourPlan'),
                        t('pricing.checkYourConnectionAndTryAgain'),
                        false
                    );
                }
            });
    };

    poll();
}

function showAccountRequiredModal({ icon, title, html, plan = null, requireFullAccount = false }) {
    // Carry the chosen plan through sign-in/sign-up so the user does not have to pick it again.
    const planQuery = PRICING_PLANS.includes(plan) ? `plan=${plan}` : '';
    const signInUrl = planQuery ? `/?${planQuery}` : '/';
    const signUpUrl = planQuery ? `/?signup=1&${planQuery}` : '/?signup=1';
    return Swal.fire({
        position: 'top',
        icon,
        title,
        html,
        showCancelButton: true,
        showDenyButton: !requireFullAccount,
        reverseButtons: true,
        confirmButtonText: requireFullAccount
            ? `<i class="uil uil-user-plus"></i> ${t('common.createAccount')}`
            : `<i class="uil uil-sign-in-alt"></i> ${t('common.signIn')}`,
        denyButtonText: `<i class="uil uil-user-plus"></i> ${t('common.createAccount')}`,
        cancelButtonText: t('common.cancel'),
        customClass: {
            popup: requireFullAccount ? 'pricing-account-modal pricing-account-modal-single' : 'pricing-account-modal',
            actions: 'pricing-account-actions',
            confirmButton: 'pricing-account-action',
            denyButton: 'pricing-account-action',
            cancelButton: 'pricing-account-action',
        },
        allowOutsideClick: false,
        showClass: { popup: 'animate__animated animate__fadeInDown' },
        hideClass: { popup: 'animate__animated animate__fadeOutUp' },
    }).then((result) => {
        if (result.isConfirmed) {
            window.location.href = requireFullAccount ? signUpUrl : signInUrl;
        } else if (result.isDenied) {
            window.location.href = signUpUrl;
        }
    });
}

async function startCheckout(plan, button) {
    if (
        plan === 'yearly' &&
        currentBilling?.subscriptionType === 'monthly' &&
        currentBilling.active &&
        currentBilling.hasRecurringSubscription
    ) {
        return upgradeToYearly(button);
    }

    if (
        plan === 'lifetime' &&
        ['monthly', 'yearly'].includes(currentBilling?.subscriptionType) &&
        currentBilling.active &&
        currentBilling.hasRecurringSubscription
    ) {
        const planName = currentBilling.subscriptionType === 'yearly' ? 'annual' : 'monthly';
        const result = await Swal.fire({
            position: 'top',
            icon: 'question',
            title: t('pricing.upgradeToLifetime2'),
            text: t('pricing.afterLifetimeAccessIsConfirmedYour', { plan: planName }),
            showCancelButton: true,
            reverseButtons: true,
            confirmButtonText: t('pricing.continueToStripe'),
            customClass: {
                popup: 'pricing-confirm-modal',
                actions: 'pricing-modal-actions',
                confirmButton: 'pricing-modal-action',
                cancelButton: 'pricing-modal-action',
            },
        });
        if (!result.isConfirmed) return;
    }

    button.disabled = true;
    const originalText = button.textContent;
    button.textContent = t('pricing.openingStripe');
    stripeCheckout(plan)
        .then((data) => {
            if (data && data.url) {
                window.trackEvent?.('checkout-started', { plan });
                window.location.href = data.url;
            } else {
                popupMessage('error', t('pricing.unableToStartCheckoutPleaseTry'));
                button.disabled = false;
                button.textContent = originalText;
            }
        })
        .catch((error) => {
            console.error('Response data:', error?.response?.data);
            const response = error?.response;
            const isDemoAccount =
                response?.data?.code === 'DEMO_ACCOUNT' ||
                (response?.status === 403 && response?.data?.message?.includes('demo accounts'));
            if (
                (response?.status === 404 && response?.data?.message === 'Token not found') ||
                response?.status === 401 ||
                isDemoAccount
            ) {
                button.disabled = false;
                button.textContent = originalText;
                window.trackEvent?.('checkout-account-required', { plan, demo: isDemoAccount });
                return showAccountRequiredModal({
                    icon: 'info',
                    title: isDemoAccount ? t('pricing.createAFullAccount') : t('pricing.signInToContinue'),
                    html: isDemoAccount
                        ? t('pricing.demoAccountsCannotPurchasePlansCreate')
                        : t('pricing.signInToConnectThePurchase'),
                    plan,
                    requireFullAccount: isDemoAccount,
                });
            }
            const message =
                tServer(response?.data?.message || response?.data?.error) ||
                t('pricing.unableToStartCheckoutPleaseTry');
            popupMessage('error', message);
            button.disabled = false;
            button.textContent = originalText;
            if (response?.data?.code === 'PLAN_ALREADY_ACTIVE') loadPricingBilling();
        });
}

async function deleteMyAccount(button) {
    const result = await Swal.fire({
        allowOutsideClick: false,
        position: 'top',
        icon: 'warning',
        title: t('common.deleteYourAccount'),
        text: t('common.thisPermanentlyDeletesYourAccountAnd'),
        showCancelButton: true,
        focusCancel: true,
        reverseButtons: true,
        confirmButtonText: t('pricing.deleteAccount'),
        cancelButtonText: t('pricing.keepAccount'),
        customClass: {
            popup: 'pricing-confirm-modal',
            actions: 'pricing-modal-actions',
            confirmButton: 'pricing-modal-action swal-action-danger',
            cancelButton: 'pricing-modal-action',
        },
    });
    if (!result.isConfirmed) return;

    button.disabled = true;
    try {
        const me = await userGetMe();
        await userDelete(me._id);
        clearStoredSession();
        window.location.href = '/logout';
    } catch (error) {
        button.disabled = false;
        popupMessage('error', tServer(error?.response?.data?.message) || t('pricing.unableToDeleteYourAccountPlease'));
    }
}

async function upgradeToYearly(button) {
    const result = await Swal.fire({
        position: 'top',
        icon: 'question',
        title: t('pricing.upgradeToAnnual2'),
        text: t('pricing.yourAnnualPlanStartsNowStripe'),
        showCancelButton: true,
        reverseButtons: true,
        confirmButtonText: t('pricing.upgradeNow'),
        customClass: {
            popup: 'pricing-confirm-modal',
            actions: 'pricing-modal-actions',
            confirmButton: 'pricing-modal-action',
            cancelButton: 'pricing-modal-action',
        },
    });
    if (!result.isConfirmed) return;

    button.disabled = true;
    const originalText = button.textContent;
    button.textContent = t('pricing.upgrading');
    try {
        const billing = await stripeChangePlan('yearly');
        currentBilling = { ...currentBilling, ...billing };
        renderPricingBilling(currentBilling);
        if (billing.active && billing.subscriptionType === 'yearly') {
            redirectToDashboard();
            return;
        }
        popupMessage('info', t('pricing.yourAnnualUpgradeIsAwaitingPayment'));
    } catch (error) {
        popupMessage('error', tServer(error?.response?.data?.message) || t('pricing.unableToUpgradeYourPlanPlease'));
        button.disabled = false;
        button.textContent = originalText;
        loadPricingBilling();
    }
}

function openBillingPortal() {
    const button = document.getElementById('pricingManageBilling');
    button.disabled = true;
    stripePortal()
        .then((data) => {
            if (data?.url) window.location.href = data.url;
            else throw new Error(t('pricing.missingBillingPortalUrl'));
        })
        .catch((error) => {
            popupMessage('error', tServer(error?.response?.data?.message) || t('pricing.unableToOpenBillingPleaseTry'));
            button.disabled = false;
        });
}
