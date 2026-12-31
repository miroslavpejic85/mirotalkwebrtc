'use strict';

const urlParams = new URLSearchParams(window.location.search);
const token = urlParams.get('token');
const isAccountSetup = urlParams.get('setup') === '1';
const form = document.getElementById('resetPasswordForm');
const submitButton = form.querySelector('button[type="submit"]');
const statusMessage = document.getElementById('formStatus');
const resetFields = document.getElementById('resetFields');
const actionLabel = isAccountSetup ? t('auth.setPassword') : t('auth.resetPassword');
const progressLabel = isAccountSetup ? t('auth.settingPassword') : t('auth.resetting');

if (isAccountSetup) {
    document.title = t('auth.mirotalkWebrtcSetPassword');
    document.getElementById('passwordPageTitle').textContent = t('auth.setYourPassword');
    document.getElementById('passwordPageDescription').textContent = t('auth.chooseASecurePasswordToFinish');
    document.getElementById('requestPasswordLink').lastChild.textContent = ` ${t('auth.requestNewSetupLink')}`;
    submitButton.querySelector('span').textContent = actionLabel;
    statusMessage.textContent = t('auth.verifyingSetupLink');
}

function setFormStatus(type, message) {
    statusMessage.className = `form-status ${type}`;
    statusMessage.textContent = message;
    statusMessage.hidden = !message;
}

function setSubmitting(isSubmitting) {
    submitButton.disabled = isSubmitting;
    submitButton.querySelector('span').textContent = isSubmitting ? progressLabel : actionLabel;
}

async function initializeResetForm() {
    form.setAttribute('aria-busy', 'true');

    if (!token) {
        setFormStatus('error', isAccountSetup ? t('auth.setupLinkInvalid') : t('auth.resetLinkInvalid'));
        form.setAttribute('aria-busy', 'false');
        return;
    }

    try {
        const response = await passwordResetVerify(token);

        if (!response.valid) {
            setFormStatus('error', isAccountSetup ? t('auth.setupLinkExpired') : t('auth.resetLinkExpired'));
            return;
        }

        const linkUrl = window.location.href;
        window.history.replaceState({}, document.title, window.location.pathname);
        // Changing the language reloads the page, which needs the link token again.
        document.addEventListener('i18n:beforereload', () => window.history.replaceState({}, document.title, linkUrl));
        resetFields.hidden = false;
        setFormStatus('', '');
        document.getElementById('password').focus();
    } catch (err) {
        console.error('Token verification error:', err);
        const serverMessage = err.response?.data?.message;
        const errorMessage =
            isAccountSetup && /reset token/i.test(serverMessage || '')
                ? t('auth.thisAccountSetupLinkIsInvalid')
                : tServer(serverMessage) || t('auth.thisPasswordResetLinkIsInvalid');
        setFormStatus('error', errorMessage);
    } finally {
        form.setAttribute('aria-busy', 'false');
    }
}

initializeResetForm();

form.addEventListener('submit', async (e) => {
    e.preventDefault();

    const password = document.getElementById('password').value;
    const confirmPassword = document.getElementById('confirmPassword').value;

    setFormStatus('', '');

    if (!password || !confirmPassword) {
        setFormStatus('warning', t('auth.pleaseFillInBothPasswordFields'));
        return;
    }

    if (password !== confirmPassword) {
        setFormStatus('warning', t('common.passwordsDoNotMatch'));
        return;
    }

    if (password.length < 6) {
        setFormStatus('warning', t('auth.passwordMustBeAtLeast6'));
        return;
    }

    setSubmitting(true);

    try {
        const response = await passwordResetConfirm({ token, password });

        if (response.message) {
            setFormStatus(
                'success',
                isAccountSetup ? t('auth.yourPasswordIsSetAndYour') : t('auth.yourPasswordHasBeenResetYou')
            );
            form.reset();
            resetFields.hidden = true;
            form.classList.add('reset-complete');
            document.getElementById('signInLink').focus();
        }
    } catch (err) {
        console.error('Password reset error:', err);
        const errorMessage =
            tServer(err.response?.data?.message || err.message) || t('auth.anErrorOccurredPleaseTryAgain');
        setFormStatus('error', errorMessage);
        setSubmitting(false);
    }
});

// Password visibility toggle
document.querySelectorAll('.password-toggle').forEach((btn) => {
    btn.addEventListener('click', function () {
        const input = this.parentElement.querySelector('input');
        const icon = this.querySelector('i');
        const showPassword = input.type === 'password';
        input.type = showPassword ? 'text' : 'password';
        icon.classList.toggle('uil-eye', !showPassword);
        icon.classList.toggle('uil-eye-slash', showPassword);
        this.setAttribute('aria-label', showPassword ? t('common.hidePassword') : t('common.showPassword'));
        this.setAttribute('aria-pressed', String(showPassword));
    });
});
