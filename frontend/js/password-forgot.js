'use strict';

const form = document.getElementById('forgotPasswordForm');
const emailInput = document.getElementById('email');
const submitButton = form.querySelector('button[type="submit"]');
const statusMessage = document.getElementById('formStatus');

function setFormStatus(type, message) {
    statusMessage.className = `form-status ${type}`;
    statusMessage.textContent = message;
    statusMessage.hidden = !message;
}

function setSubmitting(isSubmitting) {
    form.setAttribute('aria-busy', String(isSubmitting));
    submitButton.disabled = isSubmitting;
    submitButton.querySelector('span').textContent = isSubmitting ? t('common.sending') : t('auth.sendResetLink');
}

form.addEventListener('submit', async (e) => {
    e.preventDefault();

    const email = emailInput.value.trim();
    setFormStatus('', '');

    if (!email) {
        setFormStatus('warning', t('auth.pleaseEnterYourEmailAddress'));
        emailInput.focus();
        return;
    }

    if (!emailInput.validity.valid) {
        setFormStatus('warning', t('common.enterAValidEmailAddress'));
        emailInput.focus();
        return;
    }

    setSubmitting(true);

    try {
        const response = await passwordResetRequest(email);

        if (response.message) {
            setFormStatus('success', t('auth.ifAnAccountExistsForThis'));
            emailInput.value = '';
        }
    } catch (err) {
        console.error('Forgot password error:', err);
        const body = err.response?.data;
        // The rate limit answers with plain text instead of JSON.
        const message = typeof body === 'string' && err.response.status === 429 ? body : body?.message;
        const errorMessage = tServer(message || err.message) || t('auth.anErrorOccurredPleaseTryAgain');
        setFormStatus('error', errorMessage);
    } finally {
        setSubmitting(false);
    }
});
