'use strict';

console.log('Location', window.location);

// storage
const storageUsername = window.localStorage.name || '';
const storageEmail = window.localStorage.email || '';

// signup
const signupUsernameInput = document.getElementById('signupUsernameInput');
const signupEmailIdInput = document.getElementById('signupEmailIdInput');
const signupPasswordIdInput = document.getElementById('signupPasswordIdInput');
const signupRepeatPasswordIdInput = document.getElementById('signupRepeatPasswordIdInput');
const signupConsentInput = document.getElementById('signupConsentInput');
const signupBtn = document.getElementById('signupBtn');
const signupPasswordGuidance = document.getElementById('signupPasswordGuidance');
const signupPasswordRequirements = document.getElementById('signupPasswordRequirements');
const signupPasswordHint = signupPasswordGuidance.querySelector('.password-hint');
const signupPasswordSuccess = signupPasswordGuidance.querySelector('.password-success');

// login
const loginUsernameInput = document.getElementById('loginUsernameInput');
const loginEmailIdInput = document.getElementById('loginEmailIdInput');
const loginPasswordIdInput = document.getElementById('loginPasswordIdInput');
const loginBtn = document.getElementById('loginBtn');
const pageLoadingOverlay = document.getElementById('pageLoadingOverlay');

// tabs
const tabHeader = document.querySelector('.tab-header');
const tabLogin = document.getElementById('tabLogin');
const tabSignup = document.getElementById('tabSignup');
const loginPanel = document.getElementById('loginPanel');
const signupPanel = document.getElementById('signupPanel');
const pendingConfirmationPanel = document.getElementById('pendingConfirmationPanel');
const pendingConfirmationEmail = document.getElementById('pendingConfirmationEmail');
const pendingConfirmationStatus = document.getElementById('pendingConfirmationStatus');
const resendConfirmationBtn = document.getElementById('resendConfirmationBtn');
const changeConfirmationEmailBtn = document.getElementById('changeConfirmationEmailBtn');
const pendingSignInBtn = document.getElementById('pendingSignInBtn');
let pendingRegistration = null;
let resendCountdownTimer = null;

// branding
const brandName = document.getElementById('brandName');
const brandLogo = document.getElementById('brandLogo');
const brandNameSubtitle = document.getElementById('brandNameSubtitle');
const brandImage = document.getElementById('brandImage');

// Demo loop shown in place of the default hero image
const DEFAULT_BRAND_IMAGE = '../Images/mirotalk-web.png';
const heroVideoWrap = document.getElementById('heroVideoWrap');
const heroVideo = document.getElementById('heroVideo');
const heroVideoToggle = document.getElementById('heroVideoToggle');

// Pricing page buttons
const navPricingBtn = document.getElementById('navPricingBtn');
const heroPricingBtn = document.getElementById('heroPricingBtn');

// support
const supportBtn = document.getElementById('supportBtn');
const ONBOARDING_CHECKLIST_SESSION_KEY = 'onboardingChecklistPending';

function markOnboardingChecklistPending() {
    try {
        window.sessionStorage.setItem(ONBOARDING_CHECKLIST_SESSION_KEY, '1');
    } catch (error) {
        console.warn('Unable to mark onboarding checklist as pending', error?.message || error);
    }
}

function initCursorLight() {
    const supportsPointerLight = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!supportsPointerLight || prefersReducedMotion) return;

    const light = document.createElement('div');
    light.className = 'cursor-light';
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

const config = {
    support: true,
    //...
};
!config.support && elementDisplay(supportBtn, false);

signupUsernameInput.value = storageUsername;
signupEmailIdInput.value = storageEmail;
signupPasswordIdInput.value = '';
signupRepeatPasswordIdInput.value = '';

loginUsernameInput.value = storageUsername;
loginEmailIdInput.value = storageEmail;
loginPasswordIdInput.value = '';

// Tab switching
tabLogin.addEventListener('click', () => switchTab('login'));
tabSignup.addEventListener('click', () => switchTab('signup'));
tabHeader.addEventListener('keydown', (event) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const nextTab = event.key === 'ArrowLeft' || event.key === 'Home' ? tabLogin : tabSignup;
    switchTab(nextTab === tabLogin ? 'login' : 'signup');
    nextTab.focus();
});

// Landing CTA buttons -> switch to the proper auth tab and scroll the card into view
const heroSignUpBtn = document.getElementById('heroSignUpBtn');
const heroDemoBtn = document.getElementById('heroDemoBtn');
const heroDemoNote = document.getElementById('heroDemoNote');
const closingSignUpBtn = document.getElementById('closingSignUpBtn');
const closingDemoBtn = document.getElementById('closingDemoBtn');
const navSignUpBtn = document.getElementById('navSignUpBtn');
const navSignInBtn = document.getElementById('navSignInBtn');
const switchToLoginLink = document.getElementById('switchToLoginLink');

function focusAuthCard(tab) {
    switchTab(tab);
    const card = document.querySelector('.main');
    if (card) card.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function startSignUp(location) {
    window.trackEvent?.('signup-clicked', { location });
    focusAuthCard('signup');
}

heroSignUpBtn?.addEventListener('click', () => startSignUp('hero'));
navSignUpBtn?.addEventListener('click', () => startSignUp('nav'));
closingSignUpBtn?.addEventListener('click', () => startSignUp('closing'));
navSignInBtn?.addEventListener('click', () => focusAuthCard('login'));
switchToLoginLink?.addEventListener('click', () => switchTab('login'));

// Deep-links from the pricing page:
// /?signup=1 focuses Sign up, /?plan=<plan> focuses Sign in, and the plan is remembered
// (across email confirmation) so the user lands on that plan after signing in.
const PENDING_PLAN_KEY = 'pendingPlan';
const PENDING_PLAN_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const PLAN_NAMES = { monthly: t('common.monthly'), yearly: t('common.annual'), lifetime: t('common.lifetime') };

function savePendingPlan(plan) {
    try {
        window.localStorage.setItem(PENDING_PLAN_KEY, JSON.stringify({ plan, savedAt: Date.now() }));
    } catch {}
}

function clearPendingPlan() {
    try {
        window.localStorage.removeItem(PENDING_PLAN_KEY);
    } catch {}
}

function getPendingPlan() {
    try {
        const stored = JSON.parse(window.localStorage.getItem(PENDING_PLAN_KEY) || 'null');
        if (stored && PLAN_NAMES[stored.plan] && Date.now() - stored.savedAt < PENDING_PLAN_MAX_AGE_MS) {
            return stored.plan;
        }
    } catch {}
    clearPendingPlan();
    return null;
}

function showPendingPlanHint() {
    const plan = getPendingPlan();
    const authIntroText = document.getElementById('authIntroText');
    if (plan && authIntroText) {
        authIntroText.textContent = t('home.createAnAccountOrSignIn', { plan: PLAN_NAMES[plan] });
    }
}

(function handleAuthDeepLink() {
    const params = new URLSearchParams(window.location.search);
    const plan = params.get('plan');
    if (PLAN_NAMES[plan]) savePendingPlan(plan);
    // The server only shows this page without a valid session, except for ?signup=1: drop any leftover user id.
    if (params.get('signup') !== '1') clearStoredSession();
    if (params.get('signup') === '1') {
        focusAuthCard('signup');
    } else if (PLAN_NAMES[plan]) {
        focusAuthCard('login');
    }
    if (params.has('signup') || params.has('plan')) {
        window.history.replaceState({}, document.title, '/');
    }
    showPendingPlanHint();
})();

// Demo account: if the server has demo mode enabled, show a one-click
// "Try live demo" CTA that logs in with the shared demo credentials.
// It replaces the hero and closing sign-up buttons so each keeps a single main action.
let demoCredentials = null;

function loginAsDemo() {
    if (!demoCredentials) return focusAuthCard('login');
    signIn(
        {
            username: demoCredentials.username,
            email: (demoCredentials.email || '').toLowerCase().trim(),
            password: demoCredentials.password,
        },
        { isDemo: true }
    );
}

(function initDemoMode() {
    if (sessionStorage.getItem('userDemo')) {
        demoCredentials = JSON.parse(sessionStorage.getItem('userDemo'));
        loadDemoCredentials(demoCredentials);
    } else {
        userDemoConfig()
            .then((cfg) => {
                demoCredentials = cfg;
                sessionStorage.setItem('userDemo', JSON.stringify(demoCredentials));
                loadDemoCredentials(demoCredentials);
            })
            .catch((err) => console.warn('[API] - DEMO CONFIG unavailable', err?.message));
    }

    function loadDemoCredentials(demoCredentials) {
        if (demoCredentials && demoCredentials.enabled) {
            heroSignUpBtn.hidden = true;
            closingSignUpBtn.hidden = true;
            heroDemoNote.hidden = false;
            [heroDemoBtn, closingDemoBtn].forEach((btn) => {
                btn.hidden = false;
                btn.addEventListener('click', loginAsDemo);
            });
        }
    }
})();

function switchTab(tab) {
    const showLogin = tab === 'login';
    tabHeader.hidden = false;
    pendingConfirmationPanel.hidden = true;
    pendingConfirmationPanel.classList.remove('active');
    tabLogin.classList.toggle('active', showLogin);
    tabSignup.classList.toggle('active', !showLogin);
    tabLogin.setAttribute('aria-selected', String(showLogin));
    tabSignup.setAttribute('aria-selected', String(!showLogin));
    tabLogin.tabIndex = showLogin ? 0 : -1;
    tabSignup.tabIndex = showLogin ? -1 : 0;
    loginPanel.classList.toggle('active', showLogin);
    signupPanel.classList.toggle('active', !showLogin);
    loginPanel.hidden = !showLogin;
    signupPanel.hidden = showLogin;

    if (showLogin) {
        cleanSignUpInput();
    } else {
        cleanLoginInput();
    }
}

loginPanel.addEventListener('submit', handleLogin);
signupPanel.addEventListener('submit', handleSignup);

function handleLogin(e) {
    e.preventDefault();
    cleanSignUpInput();
    if (!validateInputs(loginUsernameInput, loginEmailIdInput, loginPasswordIdInput)) return false;
    const data = gatherInputData(loginUsernameInput, loginEmailIdInput, loginPasswordIdInput);
    signIn(data);
}

function handleSignup(e) {
    e.preventDefault();
    cleanLoginInput();
    const fieldsValid = validateInputs(
        signupUsernameInput,
        signupEmailIdInput,
        signupPasswordIdInput,
        signupRepeatPasswordIdInput
    );
    const passwordValid = validateSignupPassword();
    const passwordsMatch = validateMatchingPasswords();
    const consentValid = validateConsent();
    if (!fieldsValid || !passwordValid || !passwordsMatch || !consentValid) {
        signupPanel.querySelector('[aria-invalid="true"]')?.focus();
        return false;
    }
    const data = gatherInputData(signupUsernameInput, signupEmailIdInput, signupPasswordIdInput);
    data.legalConsent = true;
    data.legalVersion = signupConsentInput.dataset.legalVersion;
    const pendingPlan = getPendingPlan();
    if (pendingPlan) data.plan = pendingPlan;
    signUp(data);
}

function gatherInputData(usernameInput, emailInput, passwordInput) {
    return {
        username: usernameInput.value.trim(),
        email: emailInput.value.toLowerCase().trim(),
        password: passwordInput.value.trim(),
    };
}

function validateInputs(...inputs) {
    let isValid = true;
    for (const input of inputs) {
        if (input.value.trim() === '') {
            setFieldError(input, t('home.fieldRequired', { field: input.placeholder }));
            isValid = false;
        } else if (input.type === 'email' && !input.validity.valid) {
            setFieldError(input, t('common.enterAValidEmailAddress'));
            isValid = false;
        } else {
            clearFieldError(input);
        }
    }
    if (!isValid) inputs.find((input) => input.getAttribute('aria-invalid') === 'true')?.focus();
    return isValid;
}

function validateMatchingPasswords() {
    if (!signupPasswordIdInput.value || !signupRepeatPasswordIdInput.value) return true;
    if (signupPasswordIdInput.value !== signupRepeatPasswordIdInput.value) {
        setFieldError(signupRepeatPasswordIdInput, t('common.passwordsDoNotMatch'));
        return false;
    }
    clearFieldError(signupRepeatPasswordIdInput);
    return true;
}

// Mirrors backend isValidPassword; evaluated on the trimmed value that is actually submitted.
function getPasswordRuleState(value) {
    const password = value.trim();
    return {
        length: password.length >= 6 && password.length <= 64 && new TextEncoder().encode(password).length <= 72,
        lowercase: /[a-z]/.test(password),
        uppercase: /[A-Z]/.test(password),
        number: /[0-9]/.test(password),
        special: /[^A-Za-z0-9]/.test(password),
    };
}

function updatePasswordRequirements() {
    const rules = getPasswordRuleState(signupPasswordIdInput.value);
    signupPasswordRequirements.querySelectorAll('[data-password-rule]').forEach((item) => {
        item.classList.toggle('met', rules[item.dataset.passwordRule]);
    });
    const isValid = Object.values(rules).every(Boolean);
    const showRules =
        !isValid && (document.activeElement === signupPasswordIdInput || signupPasswordIdInput.ariaInvalid === 'true');
    signupPasswordHint.hidden = isValid || showRules;
    signupPasswordRequirements.hidden = isValid || !showRules;
    signupPasswordSuccess.hidden = !isValid;
    return isValid;
}

function validateSignupPassword() {
    if (!signupPasswordIdInput.value) {
        updatePasswordRequirements();
        return false;
    }
    if (updatePasswordRequirements()) return true;
    setFieldError(signupPasswordIdInput, t('home.useAPasswordThatMeetsEvery'));
    updatePasswordRequirements();
    return false;
}

function validateConsent() {
    const errorId = 'signupConsentInputError';
    let error = document.getElementById(errorId);
    signupConsentInput.setAttribute('aria-invalid', String(!signupConsentInput.checked));
    signupConsentInput.closest('.legal-consent')?.classList.toggle('invalid', !signupConsentInput.checked);

    if (signupConsentInput.checked) {
        clearConsentError();
        return true;
    }

    if (!error) {
        error = document.createElement('p');
        error.id = errorId;
        error.className = 'field-error consent-error';
        signupConsentInput.closest('.legal-consent')?.insertAdjacentElement('afterend', error);
    }
    error.textContent = t('home.acceptTheTermsOfServiceAnd');
    signupConsentInput.setAttribute('aria-describedby', errorId);
    return false;
}

function setFieldError(input, message) {
    const errorId = `${input.id}Error`;
    let error = document.getElementById(errorId);
    input.setAttribute('aria-invalid', 'true');
    input.closest('.input-group')?.classList.add('invalid');

    if (!error) {
        error = document.createElement('p');
        error.id = errorId;
        error.className = 'field-error';
        input.closest('.input-group')?.insertAdjacentElement('afterend', error);
    }
    error.textContent = message;
    const descriptionIds = input === signupPasswordIdInput ? `signupPasswordGuidance ${errorId}` : errorId;
    input.setAttribute('aria-describedby', descriptionIds);
}

function clearFieldError(input) {
    document.getElementById(`${input.id}Error`)?.remove();
    input.removeAttribute('aria-invalid');
    if (input === signupPasswordIdInput) {
        input.setAttribute('aria-describedby', 'signupPasswordGuidance');
    } else {
        input.removeAttribute('aria-describedby');
    }
    input.closest('.input-group')?.classList.remove('invalid');
}

function clearConsentError() {
    document.getElementById('signupConsentInputError')?.remove();
    signupConsentInput.removeAttribute('aria-invalid');
    signupConsentInput.removeAttribute('aria-describedby');
    signupConsentInput.closest('.legal-consent')?.classList.remove('invalid');
}

[
    loginUsernameInput,
    loginEmailIdInput,
    loginPasswordIdInput,
    signupUsernameInput,
    signupEmailIdInput,
    signupPasswordIdInput,
    signupRepeatPasswordIdInput,
].forEach((input) => input.addEventListener('input', () => clearFieldError(input)));

signupPasswordIdInput.addEventListener('input', updatePasswordRequirements);
signupPasswordIdInput.addEventListener('focus', updatePasswordRequirements);
signupPasswordIdInput.addEventListener('blur', updatePasswordRequirements);
updatePasswordRequirements();

signupPasswordIdInput.addEventListener('input', () => {
    if (signupPasswordIdInput.value === signupRepeatPasswordIdInput.value) {
        clearFieldError(signupRepeatPasswordIdInput);
    }
});
signupConsentInput.addEventListener('change', validateConsent);

function rememberIdentity(data) {
    window.localStorage.name = data.username;
    window.localStorage.email = data.email;
}

function getApiErrorMessage(err) {
    const body = err?.response?.data;
    if (typeof body === 'string' && body) return tServer(body);
    return tServer(body?.message || err?.message) || t('home.somethingWentWrongPleaseTryAgain');
}

function completeSignIn(res, { isDemo = false } = {}) {
    window.sessionStorage.userId = res._id;
    if (res.welcomeMessage && !isDemo) window.sessionStorage.welcomeMessage = res.welcomeMessage;
    // Demo accounts skip billing, so keep the chosen plan for the user's own account.
    const pendingPlan = isDemo ? null : getPendingPlan();
    if (!isDemo) clearPendingPlan();
    // The sign-in response has already set the session cookie.
    window.location.href = pendingPlan ? `/client?plan=${pendingPlan}` : '/client';
}

function signIn(data, { isDemo = false } = {}) {
    rememberIdentity(data);
    pageLoadingOverlay.hidden = false;
    userLogin(data)
        .then((res) => {
            console.log('[API] - USER LOGIN RESPONSE', { pending: res.pending });
            if (res.pending) {
                pageLoadingOverlay.hidden = true;
                showPendingConfirmation(data);
                return;
            }
            if (res.twoFactorRequired || res.twoFactorSetupRequired) {
                pageLoadingOverlay.hidden = true;
                return tfaCompleteSignIn(res).then((signedIn) => {
                    if (signedIn?.expired) return popupMessage('warning', t('home.yourSignInExpiredPleaseSign'));
                    if (!signedIn?.token) return;
                    window.trackEvent?.('signin-completed');
                    completeSignIn(signedIn, { isDemo });
                });
            }
            if (res.token) {
                window.trackEvent?.(isDemo ? 'demo-started' : 'signin-completed');
                completeSignIn(res, { isDemo });
                return;
            }
            pageLoadingOverlay.hidden = true;
            window.trackEvent?.('signin-failed');
            popupMessage('warning', tServer(res.message) || t('home.unableToSignInPleaseTry'));
        })
        .catch((err) => {
            pageLoadingOverlay.hidden = true;
            console.error('[API] - USER LOGIN ERROR', err);
            const status = err?.response?.status;
            if ([401, 403, 429].includes(status)) {
                window.trackEvent?.('signin-failed');
                popupMessage('warning', getApiErrorMessage(err));
                return;
            }
            popupMessage('error', getApiErrorMessage(err));
        });
}

function signUp(data) {
    rememberIdentity(data);
    pageLoadingOverlay.hidden = false;
    const plan = data.plan || 'none';
    window.trackEvent?.('signup-submitted', { plan });
    userSignup(data)
        .then((res) => {
            console.log('[API] - USER SIGNUP RESPONSE', { pending: res.pending });
            if (res.pending) {
                pageLoadingOverlay.hidden = true;
                window.trackEvent?.('signup-confirmation-sent', { plan });
                showPendingConfirmation(data);
                return;
            }
            if (res.twoFactorSetupRequired) {
                pageLoadingOverlay.hidden = true;
                return tfaCompleteSignIn(res).then((signedIn) => {
                    if (signedIn?.expired) return popupMessage('warning', t('home.yourSignInExpiredPleaseSign'));
                    if (signedIn?.token) {
                        markOnboardingChecklistPending();
                        completeSignIn(signedIn);
                    }
                });
            }
            if (res.token) {
                window.trackEvent?.('signup-completed', { plan });
                markOnboardingChecklistPending();
                completeSignIn(res);
                return;
            }
            pageLoadingOverlay.hidden = true;
            popupMessage('warning', tServer(res.message) || t('home.unableToCreateYourAccountPlease'));
        })
        .catch((err) => {
            pageLoadingOverlay.hidden = true;
            console.error('[API] - USER SIGNUP ERROR', err);
            const body = err?.response?.data;
            if (body?.code === 'EMAIL_EXISTS') {
                window.trackEvent?.('signup-email-exists');
                setFieldError(signupEmailIdInput, tServer(body.message));
                signupEmailIdInput.focus();
                return;
            }
            if (['USERNAME_EXISTS', 'USERNAME_IS_EMAIL'].includes(body?.code)) {
                window.trackEvent?.('signup-username-refused');
                setFieldError(signupUsernameInput, tServer(body.message));
                signupUsernameInput.focus();
                return;
            }
            popupMessage(err?.response?.status >= 500 ? 'error' : 'warning', getApiErrorMessage(err));
        });
}

function showPendingConfirmation(data) {
    pendingRegistration = { ...data };
    pendingConfirmationEmail.textContent = data.email;
    pendingConfirmationStatus.textContent = '';
    tabHeader.hidden = true;
    loginPanel.hidden = true;
    signupPanel.hidden = true;
    loginPanel.classList.remove('active');
    signupPanel.classList.remove('active');
    pendingConfirmationPanel.hidden = false;
    pendingConfirmationPanel.classList.add('active');
    startResendCountdown();
}

function startResendCountdown(seconds = 30) {
    clearInterval(resendCountdownTimer);
    let secondsRemaining = seconds;
    resendConfirmationBtn.disabled = true;
    resendConfirmationBtn.innerHTML = `<i class="uil uil-clock"></i> ${t('home.resendInSecondsRemainingS', { secondsRemaining })}`;
    resendCountdownTimer = setInterval(() => {
        secondsRemaining -= 1;
        if (secondsRemaining > 0) {
            resendConfirmationBtn.innerHTML = `<i class="uil uil-clock"></i> ${t('home.resendInSecondsRemainingS', { secondsRemaining })}`;
            return;
        }
        clearInterval(resendCountdownTimer);
        resendConfirmationBtn.disabled = false;
        resendConfirmationBtn.innerHTML = `<i class="uil uil-envelope-redo"></i> ${t('home.resendConfirmation')}`;
    }, 1000);
}

resendConfirmationBtn.addEventListener('click', async () => {
    if (!pendingRegistration) return;
    resendConfirmationBtn.disabled = true;
    resendConfirmationBtn.innerHTML = `<i class="uil uil-sync"></i> ${t('common.sending')}`;
    pendingConfirmationStatus.textContent = '';
    pendingConfirmationStatus.classList.remove('error');
    try {
        const response = await userResendConfirmation(pendingRegistration);
        window.trackEvent?.('signup-confirmation-resent');
        pendingConfirmationStatus.textContent = tServer(response.message);
        startResendCountdown();
    } catch (error) {
        const response = error.response?.data;
        pendingConfirmationStatus.textContent = tServer(response?.message) || t('home.unableToResendRightNowPlease');
        pendingConfirmationStatus.classList.add('error');
        if (response?.confirmed) {
            resendConfirmationBtn.hidden = true;
            return;
        }
        resendConfirmationBtn.disabled = false;
        resendConfirmationBtn.innerHTML = `<i class="uil uil-envelope-redo"></i> ${t('common.tryAgain')}`;
    }
});

changeConfirmationEmailBtn.addEventListener('click', () => {
    clearInterval(resendCountdownTimer);
    switchTab('signup');
    signupEmailIdInput.focus();
    signupEmailIdInput.select();
});

pendingSignInBtn.addEventListener('click', () => {
    clearInterval(resendCountdownTimer);
    loginUsernameInput.value = pendingRegistration?.username || '';
    loginEmailIdInput.value = pendingRegistration?.email || '';
    switchTab('login');
    loginPasswordIdInput.focus();
});

function elementDisplay(elem, display) {
    if (!elem) return;
    elem.style.display = display ? 'block' : 'none';
}

function cleanLoginInput() {
    loginUsernameInput.value = '';
    loginEmailIdInput.value = '';
    loginPasswordIdInput.value = '';
    [loginUsernameInput, loginEmailIdInput, loginPasswordIdInput].forEach(clearFieldError);
}

function cleanSignUpInput() {
    signupUsernameInput.value = '';
    signupEmailIdInput.value = '';
    signupPasswordIdInput.value = '';
    signupRepeatPasswordIdInput.value = '';
    [signupUsernameInput, signupEmailIdInput, signupPasswordIdInput, signupRepeatPasswordIdInput].forEach(
        clearFieldError
    );
    clearConsentError();
}

// The image stays until the video really plays, so it is also the fallback (autoplay blocked, load error).
function initHeroVideo() {
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion || navigator.connection?.saveData) return;

    let pausedByUser = false;
    let isVisible = false;

    const themeSource = () =>
        document.documentElement.dataset.theme === 'light' ? heroVideo.dataset.srcLight : heroVideo.dataset.srcDark;

    const updatePlayback = () => {
        if (!isVisible || pausedByUser) return heroVideo.pause();
        if (heroVideo.getAttribute('src') !== themeSource()) heroVideo.src = themeSource();
        heroVideo.play().catch(() => {});
    };

    const showVideo = (show) => {
        heroVideoWrap.hidden = !show;
        brandImage.hidden = show;
    };

    heroVideo.muted = true;
    heroVideo.addEventListener('playing', () => showVideo(true));
    heroVideo.addEventListener('error', () => showVideo(false));

    heroVideoToggle.addEventListener('click', () => {
        pausedByUser = !pausedByUser;
        heroVideoToggle.querySelector('i').className = pausedByUser ? 'uil uil-play' : 'uil uil-pause';
        heroVideoToggle.setAttribute('aria-label', pausedByUser ? t('home.playDemoVideo') : t('home.pauseDemoVideo'));
        updatePlayback();
    });

    new MutationObserver(() => {
        if (!heroVideo.getAttribute('src')) return;
        if (pausedByUser) {
            heroVideo.preload = 'auto'; // Show the first frame even though it stays paused
            heroVideo.src = themeSource();
        }
        updatePlayback();
    }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

    new IntersectionObserver(
        (entries) => {
            isVisible = entries.at(-1).intersectionRatio >= 0.25;
            updatePlayback();
        },
        { threshold: 0.25 }
    ).observe(heroVideoWrap.parentElement);
}

function loadAppConfig(cfg) {
    if (cfg && cfg.app && cfg.app.Name && cfg.app.Logo && cfg.app.Image) {
        brandNameSubtitle.textContent = cfg.app.Name;
        brandName.textContent = cfg.app.Name;
        brandLogo.src = cfg.app.Logo;
        brandImage.dataset.themeSrcDark = cfg.app.Image;
        brandImage.src =
            document.documentElement.dataset.theme === 'light'
                ? brandImage.dataset.themeSrcLight
                : brandImage.dataset.themeSrcDark;
        if (cfg.app.Image === DEFAULT_BRAND_IMAGE) initHeroVideo();
    }
    if (cfg && cfg.saas && !cfg.saas.enabled) {
        elementDisplay(navPricingBtn, false);
        elementDisplay(heroPricingBtn, false);
    }
}

// Password visibility toggle
document.querySelectorAll('.password-toggle').forEach((btn) => {
    btn.addEventListener('click', function () {
        const input = this.parentElement.querySelector('input');
        const icon = this.querySelector('i');
        const showPassword = input.type === 'password';
        if (showPassword) {
            input.type = 'text';
            icon.classList.replace('uil-eye', 'uil-eye-slash');
        } else {
            input.type = 'password';
            icon.classList.replace('uil-eye-slash', 'uil-eye');
        }
        this.setAttribute('aria-pressed', String(showPassword));
        this.setAttribute('aria-label', showPassword ? t('common.hidePassword') : t('common.showPassword'));
    });
});

document.addEventListener('DOMContentLoaded', () => {
    if (sessionStorage.getItem('appConfig')) {
        const cfg = JSON.parse(sessionStorage.getItem('appConfig'));
        loadAppConfig(cfg);
    } else {
        getAppConfig()
            .then((cfg) => {
                sessionStorage.setItem('appConfig', JSON.stringify(cfg));
                loadAppConfig(cfg);
            })
            .catch(() => {});
    }
});
