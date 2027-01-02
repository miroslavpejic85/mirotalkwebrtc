'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { i18nGlobals } = require('./helpers/i18n');

const readFrontend = (file) => fs.readFileSync(path.resolve(__dirname, '../frontend', file), 'utf8');

test('shared dialog defaults preserve per-dialog options and toast behavior', () => {
    const calls = [];
    const mixins = [];
    const createSwal = (defaults = {}) => ({
        fire(options) {
            calls.push({ ...defaults, ...options });
            return Promise.resolve({ isConfirmed: false });
        },
        mixin(options) {
            mixins.push(options);
            return createSwal({ ...defaults, ...options });
        },
    });
    const context = { ...i18nGlobals(), Swal: createSwal() };
    vm.createContext(context);
    vm.runInContext(readFrontend('js/swal.js'), context);

    context.popupMessage('success', 'Saved');
    assert.equal(calls[0].buttonsStyling, false);
    assert.equal(calls[0].reverseButtons, true);
    assert.equal(calls[0].showCancelButton, undefined);
    assert.equal(calls[0].html, 'Saved');

    context.Swal.fire({ reverseButtons: false, customClass: { confirmButton: 'swal-action-danger' } });
    assert.equal(calls[1].reverseButtons, false);
    assert.equal(calls[1].customClass.confirmButton, 'swal-action-danger');

    context.popupMessage('toast', 'Copied', 1000);
    assert.equal(mixins.length, 2);
    assert.equal(calls[2].toast, true);
    assert.equal(calls[2].showConfirmButton, false);
    assert.equal(calls[2].timer, 1000);
});

async function openTwoFactorDialog(open) {
    let confirms = 0;
    const inputs = {};
    const getInput = (id) =>
        (inputs[id] ??= {
            value: '',
            listeners: {},
            addEventListener(type, listener) {
                this.listeners[type] = listener;
            },
            focus() {},
        });
    const context = {
        ...i18nGlobals(),
        Swal: {
            fire: async (options) => {
                options.didOpen();
                return { isConfirmed: false };
            },
            clickConfirm: () => confirms++,
        },
        document: {
            getElementById: (id) => (id.startsWith('tfa-') ? getInput(id) : null),
            createElement: () => ({}),
        },
        QRious: class {},
    };
    context.window = context;
    vm.createContext(context);
    vm.runInContext(readFrontend('js/two-factor.js'), context);
    await open(context);
    return {
        type(value) {
            const input = getInput('tfa-code');
            input.value = value;
            input.listeners.input?.({ target: input });
        },
        press(id, event) {
            getInput(id).listeners.keydown({ preventDefault() {}, ...event });
        },
        confirms: () => confirms,
    };
}

const openSignIn = (context) => context.tfaCompleteSignIn({ twoFactorRequired: true, challenge: 'c' });
const openSetup = (context) => context.tfaSetupDialog({ secret: 'ABCDEFGH', otpauthUrl: 'otpauth://totp/x' });

for (const [name, open] of [
    ['sign-in', openSignIn],
    ['setup', openSetup],
]) {
    test(`two-factor ${name} submits each complete 6-digit code once`, async () => {
        const dialog = await openTwoFactorDialog(open);
        for (const value of ['12345', 'abcd-efgh', '2345-678']) dialog.type(value);
        assert.equal(dialog.confirms(), 0);
        dialog.type('123456');
        dialog.type('123456 ');
        assert.equal(dialog.confirms(), 1);
        dialog.type('654 321');
        assert.equal(dialog.confirms(), 2);
    });
}

test('two-factor code submits on Enter, ignoring key repeat, composition and other keys', async () => {
    const dialog = await openTwoFactorDialog(openSignIn);
    dialog.press('tfa-code', { key: 'a' });
    dialog.press('tfa-code', { key: 'Enter', repeat: true });
    dialog.press('tfa-code', { key: 'Enter', isComposing: true });
    assert.equal(dialog.confirms(), 0);
    dialog.press('tfa-code', { key: 'Enter' });
    assert.equal(dialog.confirms(), 1);
});

test('turning off two-factor needs an explicit confirmation from either input', async () => {
    const dialog = await openTwoFactorDialog((context) => context.tfaDisableFlow());
    dialog.type('123456');
    assert.equal(dialog.confirms(), 0);
    dialog.press('tfa-password', { key: 'Enter' });
    dialog.press('tfa-code', { key: 'Enter' });
    assert.equal(dialog.confirms(), 2);
});

const clientSource = readFrontend('js/client.js');

function loadClientDialog(name, confirmed = false) {
    const options = [];
    const deletedIds = [];
    const redirects = [];
    const match = clientSource.match(new RegExp(`^function ${name}\\([\\s\\S]*?^\\}`, 'm'));
    assert.ok(match, `Missing dialog function: ${name}`);
    const context = {
        ...i18nGlobals(),
        Swal: {
            fire: async (settings) => {
                options.push(settings);
                return { isConfirmed: confirmed };
            },
        },
        userId: 'current-user',
        userDelete: async (id) => {
            deletedIds.push(id);
            return {};
        },
        openURL: (url) => redirects.push(url),
        logout: (url = '/logout') => redirects.push(url),
        console: { log() {} },
        popupMessage() {},
        loadUsers() {},
        loadDashboardStats() {},
        dataTable: { rows: () => ({ count: () => 2, every() {} }) },
        getActiveRoomBooking: () => null,
        linkedDeleteWarning: () => '',
        getActiveFilter: () => 'all',
    };
    vm.createContext(context);
    vm.runInContext(match[0], context);
    return { context, options, deletedIds, redirects };
}

for (const name of [
    'deleteUser',
    'deleteRegularUsers',
    'confirmDeleteRoom',
    'delAllRows',
    'delMyAccount',
    'disableRoomReminder',
]) {
    test(`${name} focuses the safe action and dismisses without deleting data`, async () => {
        const { context, options, deletedIds, redirects } = loadClientDialog(name);
        context[name]('another-user');
        await Promise.resolve();
        assert.equal(options.length, 1);
        assert.equal(options[0].showCancelButton, true);
        assert.equal(options[0].showDenyButton, undefined);
        assert.equal(options[0].focusCancel, true);
        assert.equal(options[0].customClass.confirmButton, 'swal-action-danger');
        assert.ok(options[0].confirmButtonText);
        assert.ok(options[0].cancelButtonText);
        assert.deepEqual(deletedIds, []);
        assert.deepEqual(redirects, []);
    });
}

test('confirming user deletion still deletes the selected user', async () => {
    const { context, deletedIds } = loadClientDialog('deleteUser', true);
    context.deleteUser('another-user');
    await Promise.resolve();
    assert.deepEqual(deletedIds, ['another-user']);
});

test('confirming account deletion still deletes the current account and logs out', async () => {
    const { context, deletedIds, redirects } = loadClientDialog('delMyAccount', true);
    context.delMyAccount();
    await Promise.resolve();
    await Promise.resolve();
    assert.deepEqual(deletedIds, ['current-user']);
    assert.deepEqual(redirects, ['/logout']);
});

test('logout asks for confirmation and only redirects when confirmed', async () => {
    const dismissed = loadClientDialog('confirmLogout');
    dismissed.context.confirmLogout('/logout');
    await Promise.resolve();
    assert.equal(dismissed.options.length, 1);
    assert.equal(dismissed.options[0].title, 'Log out');
    assert.equal(dismissed.options[0].showCancelButton, true);
    assert.equal(dismissed.options[0].focusCancel, true);
    assert.equal(dismissed.options[0].confirmButtonText, 'Log out');
    assert.deepEqual(dismissed.redirects, []);

    const confirmed = loadClientDialog('confirmLogout', true);
    confirmed.context.confirmLogout('/logout');
    await Promise.resolve();
    await Promise.resolve();
    assert.deepEqual(confirmed.redirects, ['/logout']);
});

for (const [file, title] of [
    ['js/client.js', 'Expired rooms found'],
    ['js/client.js', 'Recurring invitation active'],
    ['js/client.js', 'Disable recurring invitation?'],
    ['js/booking-manage.js', 'Cancel and delete booking'],
    ['js/events-manage.js', 'Delete event?'],
]) {
    test(`${title} uses a destructive confirmation and a safely focused secondary action`, () => {
        const calls = [...readFrontend(file).matchAll(/Swal\.fire\((\{[\s\S]*?\n\s*\})\)(?:\.then|;)/g)];
        const { t } = i18nGlobals();
        const call = calls.find((match) => t(match[1].match(/title: t\('([\w.]+)'\)/)?.[1]) === title);
        assert.ok(call, `Missing dialog: ${title}`);
        const options = vm.runInNewContext(`(${call[1]})`, {
            t,
            pastRooms: [{}, {}],
            linkedDeleteWarning: () => '',
        });
        assert.equal(options.showCancelButton, true);
        assert.equal(options.focusCancel, true);
        assert.equal(options.customClass.confirmButton, 'swal-action-danger');
        assert.ok(options.cancelButtonText);
        assert.equal(options.confirmButtonColor, undefined);
    });
}

function loadBookingPublish({ enabled = false, confirmed = true, saveError = null, blockTab = false } = {}) {
    const source = readFrontend('js/booking-manage.js');
    const names = [
        'publicBookingUrl',
        'selectedBookingTheme',
        'isBookingPageLive',
        'collectBookingProfile',
        'confirmPublishBookingPage',
    ];
    const elements = {
        'booking-enabled': { checked: enabled },
        'booking-slug': { value: 'my-page' },
        'availability-form': { reportValidity: () => true },
    };
    const state = { theme: 'light', dialogs: [], saved: [], validation: [], messages: [], tab: null, draftsCleared: 0 };
    const context = {
        ...i18nGlobals(),
        bookingProfile: { enabled: false, slug: 'my-page' },
        document: {
            getElementById: (id) => (elements[id] ??= { value: '' }),
            querySelector: () => ({ value: state.theme }),
        },
        window: {
            location: { origin: 'https://example.com' },
            open: () => {
                if (blockTab) return null;
                state.tab = {
                    savesBeforeOpen: state.saved.length,
                    close: () => (state.tab.closed = true),
                    location: { replace: (url) => (state.tab.url = url) },
                };
                return state.tab;
            },
        },
        Swal: {
            fire: async (options) => {
                state.dialogs.push(options);
                const value = confirmed && (await options.preConfirm());
                return { isConfirmed: !!value, value };
            },
            showValidationMessage: (message) => state.validation.push(message),
        },
        collectWeeklyHours: () => [{ dayOfWeek: 1 }],
        validateWeeklyHours: () => true,
        bookingUpdateProfile: async (data) => {
            state.saved.push(data);
            if (saveError) throw { response: { data: { message: saveError } } };
            return data;
        },
        populateBookingProfile: (profile) => {
            context.bookingProfile = profile;
            elements['booking-enabled'].checked = profile.enabled;
        },
        clearBookingDraft: () => state.draftsCleared++,
        popupMessage: (type, message) => state.messages.push(message),
        escapeHtml: (value) => value,
    };
    vm.createContext(context);
    for (const name of names) {
        const match = source.match(new RegExp(`^(?:async )?function ${name}\\([\\s\\S]*?^\\}`, 'm'));
        assert.ok(match, `Missing function: ${name}`);
        vm.runInContext(match[0], context);
    }
    return { context, state };
}

test('previewing a disabled booking page turns it on and opens it from one dialog', async () => {
    const { context, state } = loadBookingPublish();
    assert.equal(context.isBookingPageLive(), false);
    assert.equal(await context.confirmPublishBookingPage({ openPage: true }), true);
    assert.equal(state.dialogs[0].title, 'Turn on bookings?');
    assert.equal(state.saved[0].enabled, true);
    assert.equal(state.tab.savesBeforeOpen, 0);
    assert.equal(state.tab.url, 'https://example.com/book/my-page');
    assert.equal(state.draftsCleared, 1);
    assert.equal(context.isBookingPageLive(), true);
});

test('declining to turn on bookings changes nothing', async () => {
    const { context, state } = loadBookingPublish({ confirmed: false });
    assert.equal(await context.confirmPublishBookingPage({ openPage: true }), false);
    assert.deepEqual(state.saved, []);
    assert.equal(state.tab, null);
    assert.equal(context.isBookingPageLive(), false);
});

test('a failed save keeps bookings off, closes the tab and shows the reason', async () => {
    const { context, state } = loadBookingPublish({ saveError: 'That public link is already in use' });
    assert.equal(await context.confirmPublishBookingPage({ openPage: true }), false);
    assert.equal(state.tab.closed, true);
    assert.deepEqual(state.validation, ['That public link is already in use']);
    assert.equal(state.draftsCleared, 0);
    assert.equal(context.isBookingPageLive(), false);
});

test('a blocked preview tab still turns bookings on and says how to open the page', async () => {
    const { context, state } = loadBookingPublish({ blockTab: true });
    assert.equal(await context.confirmPublishBookingPage({ openPage: true }), true);
    assert.match(state.messages[0], /Click Preview page/);
});

test('a switch turned on but not saved asks to save, and sharing opens no tab', async () => {
    const { context, state } = loadBookingPublish({ enabled: true });
    assert.equal(await context.confirmPublishBookingPage(), true);
    assert.equal(state.dialogs[0].title, 'Save changes?');
    assert.equal(state.tab, null);
});

test('an unsaved theme is saved before the live page is previewed', async () => {
    const { context, state } = loadBookingPublish({ enabled: true });
    context.bookingProfile = { enabled: true, slug: 'my-page' };
    assert.equal(context.isBookingPageLive(), true);
    state.theme = 'dark';
    assert.equal(context.isBookingPageLive(), false);
    assert.equal(await context.confirmPublishBookingPage({ openPage: true }), true);
    assert.equal(state.saved[0].theme, 'dark');
    assert.equal(context.isBookingPageLive(), true);
});

function contrastWithWhite(hex) {
    const rgb = hex.match(/[a-f\d]{2}/gi).map((channel) => {
        const value = parseInt(channel, 16) / 255;
        return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    });
    const luminance = rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722;
    return 1.05 / (luminance + 0.05);
}

test('dialog actions suppress ordinary focus decoration but retain a keyboard focus outline', () => {
    const styles = readFrontend('css/common.css');
    const focus = styles.match(/\.swal2-actions \.swal2-confirm:focus,[^{]+\{([^}]+)\}/);
    const focusVisible = styles.match(/\.swal2-actions \.swal2-confirm:focus-visible,[^{]+\{([^}]+)\}/);
    assert.ok(focus);
    assert.ok(focusVisible);
    for (const button of ['confirm', 'cancel', 'deny']) {
        assert.ok(focus[0].includes(`.swal2-${button}:focus`));
        assert.ok(focusVisible[0].includes(`.swal2-${button}:focus-visible`));
    }
    assert.match(focus[1], /outline: none;/);
    assert.match(focus[1], /box-shadow: none;/);
    assert.match(focusVisible[1], /outline: 2px solid var\(--accent-color\);/);
    assert.match(focusVisible[1], /outline-offset: 3px;/);
});

test('translated dialog labels can wrap and share full-width mobile actions', () => {
    const styles = readFrontend('css/common.css');
    assert.match(styles, /white-space: normal;/);
    assert.match(styles, /overflow-wrap: anywhere;/);
    assert.match(styles, /@media \(max-width: 480px\)/);
    assert.match(styles, /flex: 1 1 100%;\s+width: 100%;/);
    const demoStyles = readFrontend('css/client.css');
    assert.match(demoStyles, /\.swal2-actions\.demo-account-actions\s*\{\s*width: calc\(100% - 40px\);/);
    assert.match(demoStyles, /\.swal2-actions \.demo-account-button\s*\{\s*flex: 1 1 190px;\s*\}/);
    assert.match(clientSource, /actions: 'demo-account-actions'/);
    assert.match(readFrontend('css/pricing.css'), /@media \(max-width: 480px\)/);
});

test('primary and destructive button backgrounds meet WCAG AA contrast for white text', () => {
    const styles = readFrontend('css/common.css');
    const backgrounds = [...styles.matchAll(/background-color: (#[a-f\d]{6});/gi)].map((match) => match[1]);
    assert.equal(backgrounds.length, 4);
    for (const color of backgrounds) {
        assert.ok(contrastWithWhite(color) >= 4.5, `${color} must have at least 4.5:1 contrast against white`);
    }
});
