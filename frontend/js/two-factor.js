'use strict';

// Two-factor sign-in UI shared by the sign-in page (home.html) and the workspace (client.html).

function tfaEscape(value) {
    const span = document.createElement('span');
    span.textContent = String(value ?? '');
    return span.innerHTML;
}

function tfaErrorMessage(error, fallback) {
    return tServer(error?.response?.data?.message || error?.message) || fallback;
}

const tfaSwalBase = {
    position: 'top',
    allowOutsideClick: false,
    showCancelButton: true,
    reverseButtons: true,
    cancelButtonText: t('common.cancel'),
    showClass: { popup: 'animate__animated animate__fadeInDown' },
    hideClass: { popup: 'animate__animated animate__fadeOutUp' },
};

function tfaCodeInputHtml(id, placeholder = '123456') {
    return `<input id="${id}" class="swal2-input tfa-code-input" inputmode="numeric" autocomplete="one-time-code" maxlength="9" placeholder="${placeholder}" aria-label="${t('twoFactor.verificationCode')}" />`;
}

// SweetAlert only confirms on Enter for its built-in inputs, so custom inputs need their own handler.
function tfaConfirmOnEnter(inputId) {
    document.getElementById(inputId)?.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter' || event.isComposing) return;
        event.preventDefault();
        if (!event.repeat) Swal.clickConfirm();
    });
}

// Confirms once 6 digits are entered. The same code is never resubmitted, as failed attempts lock the account.
function tfaConfirmWhenComplete(inputId) {
    let lastCode = null;
    document.getElementById(inputId).addEventListener('input', (event) => {
        const code = event.target.value.replace(/\s/g, '');
        if (!/^\d{6}$/.test(code) || code === lastCode) return;
        lastCode = code;
        Swal.clickConfirm();
    });
}

// Shows the error and returns the focus to the input, which loses it while the dialog is verifying.
function tfaReject(inputId, message) {
    Swal.showValidationMessage(message);
    const input = document.getElementById(inputId);
    input.focus();
    input.select();
    return false;
}

// Asks for an authenticator (or backup) code and passes it to submit(code); submit errors are shown inline.
function tfaPromptCode({
    title,
    text,
    confirmText = t('twoFactor.verify'),
    submit,
    extraHtml = '',
    collect,
    submitWhenComplete = false,
}) {
    return Swal.fire({
        ...tfaSwalBase,
        icon: 'info',
        title,
        html: `<p class="tfa-text">${text}</p>${extraHtml}${tfaCodeInputHtml('tfa-code', t('twoFactor.n123456OrBackupCode'))}`,
        confirmButtonText: `<i class="uil uil-shield-check"></i> ${confirmText}`,
        showLoaderOnConfirm: true,
        didOpen: () => {
            tfaConfirmOnEnter('tfa-password');
            tfaConfirmOnEnter('tfa-code');
            if (submitWhenComplete) tfaConfirmWhenComplete('tfa-code');
            document.getElementById(extraHtml ? 'tfa-password' : 'tfa-code')?.focus();
        },
        preConfirm: async () => {
            const code = document.getElementById('tfa-code').value.trim();
            const extra = collect ? collect() : {};
            if (extra === false) return false;
            if (!code) {
                return tfaReject('tfa-code', t('twoFactor.enterThe6DigitCodeFrom'));
            }
            try {
                return await submit(code, extra);
            } catch (error) {
                if (error?.response?.data?.code === 'TWO_FACTOR_EXPIRED') return { expired: true, error };
                const inputId = error?.response?.data?.code === 'INVALID_PASSWORD' ? 'tfa-password' : 'tfa-code';
                return tfaReject(inputId, tfaErrorMessage(error, t('twoFactor.invalidVerificationCode')));
            }
        },
    }).then((result) => (result.isConfirmed ? result.value : null));
}

// Shows the QR code + manual key, then verifies the first code with verify(code).
function tfaSetupDialog({ secret, otpauthUrl, title = t('twoFactor.setUpTwoFactorSignIn'), intro, verify }) {
    const groupedSecret = secret.replace(/(.{4})/g, '$1 ').trim();
    return Swal.fire({
        ...tfaSwalBase,
        icon: undefined,
        title,
        width: 480,
        html: `<div class="tfa-setup">
            ${intro ? `<p class="tfa-text">${intro}</p>` : ''}
            <ol class="tfa-steps">
                <li>${t('twoFactor.scanTheQrCodeWithAn')}</li>
                <li>${t('twoFactor.enterThe6DigitCodeThe')}</li>
            </ol>
            <canvas id="tfa-qr" class="tfa-qr" aria-label="${t('twoFactor.twoFactorQrCode')}"></canvas>
            <details class="tfa-manual"><summary>${t('twoFactor.cantScanEnterThisKeyManually')}</summary><code id="tfa-secret">${tfaEscape(groupedSecret)}</code></details>
            ${tfaCodeInputHtml('tfa-code')}
        </div>`,
        confirmButtonText: `<i class="uil uil-shield-check"></i> ${t('twoFactor.verifyAndTurnOn')}`,
        showLoaderOnConfirm: true,
        didOpen: () => {
            new QRious({ element: document.getElementById('tfa-qr'), value: otpauthUrl, size: 200 });
            tfaConfirmOnEnter('tfa-code');
            tfaConfirmWhenComplete('tfa-code');
            document.getElementById('tfa-code').focus();
        },
        preConfirm: async () => {
            const code = document.getElementById('tfa-code').value.trim();
            if (!/^\d{6}$/.test(code.replace(/\s/g, ''))) {
                return tfaReject('tfa-code', t('twoFactor.enterThe6DigitCodeFromYour'));
            }
            try {
                return await verify(code);
            } catch (error) {
                if (error?.response?.data?.code === 'TWO_FACTOR_EXPIRED') return { expired: true, error };
                return tfaReject('tfa-code', tfaErrorMessage(error, t('twoFactor.invalidVerificationCode')));
            }
        },
    }).then((result) => (result.isConfirmed ? result.value : null));
}

function tfaDownloadBackupCodes(codes) {
    const appName = document.title.split(' - ')[0] || 'MiroTalk';
    const text = [
        t('twoFactor.backupFileTitle', { appName }),
        t('twoFactor.backupFileGenerated', { date: new Date().toLocaleString(getLocale()) }),
        t('twoFactor.backupFileNote'),
        '',
        ...codes,
        '',
    ].join('\n');
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
    link.download = 'two-factor-backup-codes.txt';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

function tfaShowBackupCodes(codes) {
    return Swal.fire({
        ...tfaSwalBase,
        showCancelButton: false,
        icon: 'success',
        title: t('twoFactor.saveYourBackupCodes'),
        width: 480,
        html: `<p class="tfa-text">${t('twoFactor.ifYouLoseYourPhoneSign')}</p>
            <div class="tfa-backup-codes">${codes.map((code) => `<code>${tfaEscape(code)}</code>`).join('')}</div>
            <div class="tfa-backup-actions">
                <button type="button" id="tfa-copy" class="swal2-styled swal2-cancel"><i class="uil uil-copy"></i> ${t('twoFactor.copy')}</button>
                <button type="button" id="tfa-download" class="swal2-styled swal2-cancel"><i class="uil uil-download-alt"></i> ${t('twoFactor.download')}</button>
            </div>`,
        confirmButtonText: `<i class='uil uil-check'></i> ${t('twoFactor.iSavedMyCodes')}`,
        didOpen: () => {
            document.getElementById('tfa-copy').addEventListener('click', async () => {
                await navigator.clipboard.writeText(codes.join('\n'));
                document.getElementById('tfa-copy').innerHTML =
                    `<i class="uil uil-check"></i> ${t('twoFactor.copied')}`;
            });
            document.getElementById('tfa-download').addEventListener('click', () => tfaDownloadBackupCodes(codes));
        },
    });
}

// Sign-in page: second step after the password. Resolves with the signed-in user, or null if canceled/expired.
async function tfaCompleteSignIn(loginResponse) {
    if (loginResponse.twoFactorSetupRequired) {
        const result = await tfaSetupDialog({
            secret: loginResponse.secret,
            otpauthUrl: loginResponse.otpauthUrl,
            title: t('twoFactor.twoFactorSignInRequired'),
            intro: t('twoFactor.yourAdministratorRequiresTwoFactorSign'),
            verify: (code) => userLoginTwoFactor({ challenge: loginResponse.challenge, code }),
        });
        if (!result || result.expired) return result;
        await tfaShowBackupCodes(result.backupCodes || []);
        return result;
    }
    const result = await tfaPromptCode({
        title: t('common.twoFactorSignIn'),
        text: t('twoFactor.enterThe6DigitCodeFromYourAuthenticator'),
        submit: (code) => userLoginTwoFactor({ challenge: loginResponse.challenge, code }),
        submitWhenComplete: true,
    });
    if (result && !result.expired && result.backupCodesRemaining !== undefined && result.backupCodesRemaining <= 2) {
        sessionStorage.setItem(
            'welcomeMessage',
            `<p>${t('twoFactor.fewBackupCodesLeft', { count: result.backupCodesRemaining })}</p>`
        );
    }
    return result;
}

// ---- Workspace (client.html): Account > Two-factor sign-in ----

function tfaRenderStatus(status) {
    const section = document.getElementById('accountTwoFactorSection');
    if (!section) return;
    section.classList.toggle('hidden', !status.available && !status.enabled);
    const badge = document.getElementById('account-2fa-status');
    const detail = document.getElementById('account-2fa-detail');
    badge.textContent = status.enabled ? t('common.on') : t('common.off');
    badge.className = `account-billing-status ${status.enabled ? 'is-active' : 'is-inactive'}`;
    detail.textContent = status.enabled
        ? `${t('twoFactor.backupCodesLeft', { count: status.backupCodesRemaining })}${status.required ? ` · ${t('twoFactor.requiredForAdmins')}` : ''}`
        : status.required
          ? t('twoFactor.requiredForAdminAccounts')
          : t('twoFactor.protectYourAccountWithAnAuthenticator');
    document.getElementById('account-2fa-enable').classList.toggle('hidden', status.enabled || !status.available);
    document.getElementById('account-2fa-codes').classList.toggle('hidden', !status.enabled);
    document.getElementById('account-2fa-disable').classList.toggle('hidden', !status.enabled || status.required);
}

window.loadTwoFactorStatus = async function () {
    try {
        tfaRenderStatus(await twoFactorStatus());
    } catch (error) {
        console.error('[API] - TWO-FACTOR STATUS ERROR', error);
    }
};

const tfaPasswordHtml = `<input id="tfa-password" type="password" class="swal2-input" placeholder="${t('common.currentPassword')}" autocomplete="current-password" aria-label="${t('common.currentPassword')}" />`;

async function tfaEnableFlow() {
    const passwordResult = await Swal.fire({
        ...tfaSwalBase,
        icon: 'info',
        title: t('twoFactor.turnOnTwoFactorSignIn'),
        html: `<p class="tfa-text">${t('twoFactor.confirmYourPasswordToContinue')}</p>${tfaPasswordHtml}`,
        confirmButtonText: t('twoFactor.continue'),
        showLoaderOnConfirm: true,
        didOpen: () => {
            tfaConfirmOnEnter('tfa-password');
            document.getElementById('tfa-password').focus();
        },
        preConfirm: async () => {
            const password = document.getElementById('tfa-password').value;
            if (!password) {
                return tfaReject('tfa-password', t('twoFactor.enterYourCurrentPassword'));
            }
            try {
                return await twoFactorSetup(password);
            } catch (error) {
                return tfaReject('tfa-password', tfaErrorMessage(error, t('twoFactor.unableToStartSetup')));
            }
        },
    });
    if (!passwordResult.isConfirmed) return;
    const enabled = await tfaSetupDialog({ ...passwordResult.value, verify: (code) => twoFactorEnable(code) });
    if (!enabled) return;
    await tfaShowBackupCodes(enabled.backupCodes);
    popupMessage('toast', t('twoFactor.twoFactorSignInIsOn'));
    window.loadTwoFactorStatus();
}

async function tfaNewCodesFlow() {
    const result = await tfaPromptCode({
        title: t('common.newBackupCodes'),
        text: t('twoFactor.enterACodeFromYourAuthenticator'),
        confirmText: t('twoFactor.createNewCodes'),
        submit: (code) => twoFactorNewBackupCodes(code),
    });
    if (!result?.backupCodes) return;
    await tfaShowBackupCodes(result.backupCodes);
    window.loadTwoFactorStatus();
}

async function tfaDisableFlow() {
    const result = await tfaPromptCode({
        title: t('twoFactor.turnOffTwoFactorSignIn'),
        text: t('twoFactor.yourAccountWillBeProtectedBy'),
        confirmText: t('common.turnOff'),
        extraHtml: tfaPasswordHtml,
        collect: () => {
            const password = document.getElementById('tfa-password').value;
            if (!password) {
                return tfaReject('tfa-password', t('twoFactor.enterYourCurrentPassword'));
            }
            return { password };
        },
        submit: (code, { password }) => twoFactorDisable(password, code),
    });
    if (!result || result.enabled !== false) return;
    popupMessage('toast', t('twoFactor.twoFactorSignInIsOff'));
    window.loadTwoFactorStatus();
}

// Users table (admin): recovery for a user who lost the authenticator and backup codes.
window.resetUserTwoFactor = async function (id) {
    const email = document.getElementById(`uemail_${id}`)?.value || t('twoFactor.thisUser');
    const result = await Swal.fire({
        ...tfaSwalBase,
        icon: 'warning',
        title: t('twoFactor.resetTwoFactorSignIn'),
        html: t('twoFactor.emailWillBeAbleToSign', { email: tfaEscape(email) }),
        confirmButtonText: `<i class="uil uil-shield-slash"></i> ${t('twoFactor.reset')}`,
        customClass: { confirmButton: 'swal-action-danger' },
        focusCancel: true,
    });
    if (!result.isConfirmed) return;
    try {
        await twoFactorAdminReset(id);
        popupMessage('toast', t('twoFactor.twoFactorSignInReset'));
        window.loadUsers?.();
    } catch (error) {
        popupMessage('error', tfaErrorMessage(error, t('twoFactor.unableToResetTwoFactorSign')));
    }
};

document.getElementById('account-2fa-enable')?.addEventListener('click', tfaEnableFlow);
document.getElementById('account-2fa-codes')?.addEventListener('click', tfaNewCodesFlow);
document.getElementById('account-2fa-disable')?.addEventListener('click', tfaDisableFlow);
