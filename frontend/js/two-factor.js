'use strict';

// Two-factor sign-in UI shared by the sign-in page (home.html) and the workspace (client.html).

function tfaEscape(value) {
    const span = document.createElement('span');
    span.textContent = String(value ?? '');
    return span.innerHTML;
}

function tfaErrorMessage(error, fallback) {
    return error?.response?.data?.message || error?.message || fallback;
}

const tfaSwalBase = {
    position: 'top',
    allowOutsideClick: false,
    showCancelButton: true,
    reverseButtons: true,
    cancelButtonText: 'Cancel',
    showClass: { popup: 'animate__animated animate__fadeInDown' },
    hideClass: { popup: 'animate__animated animate__fadeOutUp' },
};

function tfaCodeInputHtml(id, placeholder = '123456') {
    return `<input id="${id}" class="swal2-input tfa-code-input" inputmode="numeric" autocomplete="one-time-code" maxlength="9" placeholder="${placeholder}" aria-label="Verification code" />`;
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
    confirmText = 'Verify',
    submit,
    extraHtml = '',
    collect,
    submitWhenComplete = false,
}) {
    return Swal.fire({
        ...tfaSwalBase,
        icon: 'info',
        title,
        html: `<p class="tfa-text">${text}</p>${extraHtml}${tfaCodeInputHtml('tfa-code', '123456 or backup code')}`,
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
                return tfaReject('tfa-code', 'Enter the 6-digit code from your authenticator app or a backup code');
            }
            try {
                return await submit(code, extra);
            } catch (error) {
                if (error?.response?.data?.code === 'TWO_FACTOR_EXPIRED') return { expired: true, error };
                const inputId = error?.response?.data?.code === 'INVALID_PASSWORD' ? 'tfa-password' : 'tfa-code';
                return tfaReject(inputId, tfaErrorMessage(error, 'Invalid verification code'));
            }
        },
    }).then((result) => (result.isConfirmed ? result.value : null));
}

// Shows the QR code + manual key, then verifies the first code with verify(code).
function tfaSetupDialog({ secret, otpauthUrl, title = 'Set up two-factor sign-in', intro, verify }) {
    const groupedSecret = secret.replace(/(.{4})/g, '$1 ').trim();
    return Swal.fire({
        ...tfaSwalBase,
        icon: undefined,
        title,
        width: 480,
        html: `<div class="tfa-setup">
            ${intro ? `<p class="tfa-text">${intro}</p>` : ''}
            <ol class="tfa-steps">
                <li>Scan the QR code with an authenticator app (Google Authenticator, Microsoft Authenticator, 1Password, Authy...).</li>
                <li>Enter the 6-digit code the app shows.</li>
            </ol>
            <canvas id="tfa-qr" class="tfa-qr" aria-label="Two-factor QR code"></canvas>
            <details class="tfa-manual"><summary>Can't scan? Enter this key manually</summary><code id="tfa-secret">${tfaEscape(groupedSecret)}</code></details>
            ${tfaCodeInputHtml('tfa-code')}
        </div>`,
        confirmButtonText: '<i class="uil uil-shield-check"></i> Verify and turn on',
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
                return tfaReject('tfa-code', 'Enter the 6-digit code from your authenticator app');
            }
            try {
                return await verify(code);
            } catch (error) {
                if (error?.response?.data?.code === 'TWO_FACTOR_EXPIRED') return { expired: true, error };
                return tfaReject('tfa-code', tfaErrorMessage(error, 'Invalid verification code'));
            }
        },
    }).then((result) => (result.isConfirmed ? result.value : null));
}

function tfaDownloadBackupCodes(codes) {
    const appName = document.title.split(' - ')[0] || 'MiroTalk';
    const text = `${appName} two-factor backup codes\nGenerated: ${new Date().toLocaleString()}\nEach code works once.\n\n${codes.join('\n')}\n`;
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
        title: 'Save your backup codes',
        width: 480,
        html: `<p class="tfa-text">If you lose your phone, sign in with one of these codes. <strong>Each code works once</strong> and they will not be shown again.</p>
            <div class="tfa-backup-codes">${codes.map((code) => `<code>${tfaEscape(code)}</code>`).join('')}</div>
            <div class="tfa-backup-actions">
                <button type="button" id="tfa-copy" class="swal2-styled swal2-cancel"><i class="uil uil-copy"></i> Copy</button>
                <button type="button" id="tfa-download" class="swal2-styled swal2-cancel"><i class="uil uil-download-alt"></i> Download</button>
            </div>`,
        confirmButtonText: "<i class='uil uil-check'></i> I saved my codes",
        didOpen: () => {
            document.getElementById('tfa-copy').addEventListener('click', async () => {
                await navigator.clipboard.writeText(codes.join('\n'));
                document.getElementById('tfa-copy').innerHTML = '<i class="uil uil-check"></i> Copied';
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
            title: 'Two-factor sign-in required',
            intro: 'Your administrator requires two-factor sign-in for admin accounts. Set it up to continue.',
            verify: (code) => userLoginTwoFactor({ challenge: loginResponse.challenge, code }),
        });
        if (!result || result.expired) return result;
        await tfaShowBackupCodes(result.backupCodes || []);
        return result;
    }
    const result = await tfaPromptCode({
        title: 'Two-factor sign-in',
        text: 'Enter the 6-digit code from your authenticator app. Lost your phone? Use one of your backup codes.',
        submit: (code) => userLoginTwoFactor({ challenge: loginResponse.challenge, code }),
        submitWhenComplete: true,
    });
    if (result && !result.expired && result.backupCodesRemaining !== undefined && result.backupCodesRemaining <= 2) {
        sessionStorage.setItem(
            'welcomeMessage',
            `<p>You have <strong>${result.backupCodesRemaining}</strong> backup codes left. Create new ones in Account &gt; Two-factor sign-in.</p>`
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
    badge.textContent = status.enabled ? 'On' : 'Off';
    badge.className = `account-billing-status ${status.enabled ? 'is-active' : 'is-inactive'}`;
    detail.textContent = status.enabled
        ? `${status.backupCodesRemaining} backup code${status.backupCodesRemaining === 1 ? '' : 's'} left${status.required ? ' · required for admins' : ''}`
        : status.required
          ? 'Required for admin accounts'
          : 'Protect your account with an authenticator app';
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

const tfaPasswordHtml =
    '<input id="tfa-password" type="password" class="swal2-input" placeholder="Current password" autocomplete="current-password" aria-label="Current password" />';

async function tfaEnableFlow() {
    const passwordResult = await Swal.fire({
        ...tfaSwalBase,
        icon: 'info',
        title: 'Turn on two-factor sign-in',
        html: `<p class="tfa-text">Confirm your password to continue.</p>${tfaPasswordHtml}`,
        confirmButtonText: 'Continue',
        showLoaderOnConfirm: true,
        didOpen: () => {
            tfaConfirmOnEnter('tfa-password');
            document.getElementById('tfa-password').focus();
        },
        preConfirm: async () => {
            const password = document.getElementById('tfa-password').value;
            if (!password) {
                return tfaReject('tfa-password', 'Enter your current password');
            }
            try {
                return await twoFactorSetup(password);
            } catch (error) {
                return tfaReject('tfa-password', tfaErrorMessage(error, 'Unable to start setup'));
            }
        },
    });
    if (!passwordResult.isConfirmed) return;
    const enabled = await tfaSetupDialog({ ...passwordResult.value, verify: (code) => twoFactorEnable(code) });
    if (!enabled) return;
    await tfaShowBackupCodes(enabled.backupCodes);
    popupMessage('toast', 'Two-factor sign-in is on');
    window.loadTwoFactorStatus();
}

async function tfaNewCodesFlow() {
    const result = await tfaPromptCode({
        title: 'New backup codes',
        text: 'Enter a code from your authenticator app. Your current backup codes will stop working.',
        confirmText: 'Create new codes',
        submit: (code) => twoFactorNewBackupCodes(code),
    });
    if (!result?.backupCodes) return;
    await tfaShowBackupCodes(result.backupCodes);
    window.loadTwoFactorStatus();
}

async function tfaDisableFlow() {
    const result = await tfaPromptCode({
        title: 'Turn off two-factor sign-in',
        text: 'Your account will be protected by your password only. Confirm with your password and a code.',
        confirmText: 'Turn off',
        extraHtml: tfaPasswordHtml,
        collect: () => {
            const password = document.getElementById('tfa-password').value;
            if (!password) {
                return tfaReject('tfa-password', 'Enter your current password');
            }
            return { password };
        },
        submit: (code, { password }) => twoFactorDisable(password, code),
    });
    if (!result || result.enabled !== false) return;
    popupMessage('toast', 'Two-factor sign-in is off');
    window.loadTwoFactorStatus();
}

// Users table (admin): recovery for a user who lost the authenticator and backup codes.
window.resetUserTwoFactor = async function (id) {
    const email = document.getElementById(`uemail_${id}`)?.value || 'This user';
    const result = await Swal.fire({
        ...tfaSwalBase,
        icon: 'warning',
        title: 'Reset two-factor sign-in?',
        html: `<strong>${tfaEscape(email)}</strong> will be able to sign in with the password only and can set up two-factor sign-in again. Only do this after verifying the user's identity.`,
        confirmButtonText: '<i class="uil uil-shield-slash"></i> Reset',
        customClass: { confirmButton: 'swal-action-danger' },
        focusCancel: true,
    });
    if (!result.isConfirmed) return;
    try {
        await twoFactorAdminReset(id);
        popupMessage('toast', 'Two-factor sign-in reset');
        window.loadUsers?.();
    } catch (error) {
        popupMessage('error', tfaErrorMessage(error, 'Unable to reset two-factor sign-in'));
    }
};

document.getElementById('account-2fa-enable')?.addEventListener('click', tfaEnableFlow);
document.getElementById('account-2fa-codes')?.addEventListener('click', tfaNewCodesFlow);
document.getElementById('account-2fa-disable')?.addEventListener('click', tfaDisableFlow);
