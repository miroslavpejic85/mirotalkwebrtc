'use strict';

/**
 * MiroTalk WebRTC - Client component
 *
 * @link    GitHub: https://github.com/miroslavpejic85/mirotalkwebrtc
 * @link    Live demo: https://webrtc.mirotalk.com
 * @license Open source: AGPLv3 | Commercial/closed source (official channel): https://docs.mirotalk.com/sites/cme/
 * @author  Miroslav Pejic - miroslav.pejic.85@gmail.com
 * @version 2.1.93
 */

const userAgent = navigator.userAgent;
const parser = new UAParser(userAgent);
const result = parser.getResult();
const deviceType = result.device.type || 'desktop';
const isMobile = deviceType === 'mobile';

console.log('INFO', result);

const body = document.querySelector('body');
const modeToggle = body.querySelector('.mode-toggle');
const topModeToggle = document.getElementById('topModeToggle');
const demoBadge = document.getElementById('demoBadge');
const sidebar = body.querySelector('nav');
const sidebarToggle = body.querySelector('.sidebar-toggle');
const mobileNavBackdrop = document.getElementById('mobileNavBackdrop');
// Side panels sit at the end of the line: on the right, or on the left in right-to-left languages.
const panelSide = document.documentElement.dir === 'rtl' ? 'Left' : 'Right';
const mobileSidebarQuery = window.matchMedia('(max-width: 450px)');
const compactSidebarQuery = window.matchMedia('(max-width: 1000px)');
const pageLoadingOverlay = document.getElementById('pageLoadingOverlay');

const navOverview = document.getElementById('navOverview');
const navDash = document.getElementById('navDash');
const navAvailability = document.getElementById('navAvailability');
const navEvents = document.getElementById('navEvents');
const navUsers = document.getElementById('navUsers');
const navC2C = document.getElementById('navC2C');
const navP2P = document.getElementById('navP2P');
const navSFU = document.getElementById('navSFU');
const navBRO = document.getElementById('navBRO');
const navCME = document.getElementById('navCME');
const navLK = document.getElementById('navLK');
const navRND = document.getElementById('navRND');
const navResources = document.getElementById('navResources');
const navAbout = document.getElementById('navAbout');
const navSup = document.getElementById('navSup');
const navFeedback = document.getElementById('navFeedback');
const navAcc = document.getElementById('navAcc');
const navSet = document.getElementById('navSet');

const navLogoImage = document.getElementById('navLogoImage');
const navLogoLabel = document.getElementById('navLogoLabel');

const navP2PLabel = document.getElementById('navP2PLabel');
const navSFULabel = document.getElementById('navSFULabel');
const navC2CLabel = document.getElementById('navC2CLabel');
const navBROLabel = document.getElementById('navBROLabel');
const navCMELabel = document.getElementById('navCMELabel');
const navLKLabel = document.getElementById('navLKLabel');
const navRNDLabel = document.getElementById('navRNDLabel');

const rowAppName = document.getElementById('rowAppName');

const myProfile = document.getElementById('myProfile');
const topLogout = document.getElementById('topLogout');

const dsOverview = document.getElementById('dsOverview');
const dsRooms = document.getElementById('dsRooms');
const dsAvailability = document.getElementById('dsAvailability');
const dsEvents = document.getElementById('dsEvents');
const dsUsers = document.getElementById('dsUsers');

const dsDashStats = document.getElementById('dsDashStats');
const statsUsersSection = document.getElementById('statsUsersSection');
const statsRoomsSectionTitle = document.getElementById('statsRoomsSectionTitle');
const statsTypesSection = document.getElementById('statsTypesSection');
const statsTypesSectionTitle = document.getElementById('statsTypesSectionTitle');
const statTotalUsers = document.getElementById('statTotalUsers');
const statActiveUsers = document.getElementById('statActiveUsers');
const statInactiveUsers = document.getElementById('statInactiveUsers');
const statAdmins = document.getElementById('statAdmins');
const statGuests = document.getElementById('statGuests');
const statLatestUser = document.getElementById('statLatestUser');
const statTotalRoomsVal = document.getElementById('statTotalRoomsVal');
const statTotalRoomsLabel = document.getElementById('statTotalRoomsLabel');
const statTodayVal = document.getElementById('statTodayVal');
const statTodayLabel = document.getElementById('statTodayLabel');
const statUpcomingVal = document.getElementById('statUpcomingVal');
const statUpcomingLabel = document.getElementById('statUpcomingLabel');
const statMemberSince = document.getElementById('statMemberSince');
const statMemberSinceVal = document.getElementById('statMemberSinceVal');
const statTotalUsersVal = document.getElementById('statTotalUsersVal');
const statActiveUsersVal = document.getElementById('statActiveUsersVal');
const statInactiveUsersVal = document.getElementById('statInactiveUsersVal');
const statAdminsVal = document.getElementById('statAdminsVal');
const statGuestsVal = document.getElementById('statGuestsVal');
const statLatestUserVal = document.getElementById('statLatestUserVal');
const statP2PVal = document.getElementById('statP2PVal');
const statSFUVal = document.getElementById('statSFUVal');
const statC2CVal = document.getElementById('statC2CVal');
const statBROVal = document.getElementById('statBROVal');
const statCMEVal = document.getElementById('statCMEVal');
const statLKVal = document.getElementById('statLKVal');

const statsSubscriptionsSection = document.getElementById('statsSubscriptionsSection');
const statMonthlySubsVal = document.getElementById('statMonthlySubsVal');
const statYearlySubsVal = document.getElementById('statYearlySubsVal');
const statLifetimeSubsVal = document.getElementById('statLifetimeSubsVal');
const statTotalSubsVal = document.getElementById('statTotalSubsVal');

const boxesDS = document.getElementById('boxesDS');
const statsProjectsSection = document.getElementById('statsProjectsSection');
statsTypesSection.after(statsProjectsSection);

const boxP2P = document.getElementById('boxP2P');
const repoP2P = document.getElementById('repoP2P');
const starP2P = document.getElementById('starP2P');
const shieldsP2P = document.getElementById('shieldsP2P');

const boxSFU = document.getElementById('boxSFU');
const repoSFU = document.getElementById('repoSFU');
const starSFU = document.getElementById('starSFU');
const shieldsSFU = document.getElementById('shieldsSFU');

const boxC2C = document.getElementById('boxC2C');
const repoC2C = document.getElementById('repoC2C');
const starC2C = document.getElementById('starC2C');
const shieldsC2C = document.getElementById('shieldsC2C');

const boxBRO = document.getElementById('boxBRO');
const repoBRO = document.getElementById('repoBRO');
const starBRO = document.getElementById('starBRO');
const shieldsBRO = document.getElementById('shieldsBRO');

const boxCME = document.getElementById('boxCME');
const repoCME = document.getElementById('repoCME');
const starCME = document.getElementById('starCME');
const shieldsCME = document.getElementById('shieldsCME');
const boxLK = document.getElementById('boxLK');
const repoLK = document.getElementById('repoLK');
const starLK = document.getElementById('starLK');
const shieldsLK = document.getElementById('shieldsLK');
const boxRND = document.getElementById('boxRND');
const repoRND = document.getElementById('repoRND');
const starRND = document.getElementById('starRND');
const shieldsRND = document.getElementById('shieldsRND');

const p2p = document.getElementById('p2p');
const sfu = document.getElementById('sfu');
const c2c = document.getElementById('c2c');
const bro = document.getElementById('bro');
const cme = document.getElementById('cme');
const lk = document.getElementById('lk');
const rnd = document.getElementById('rnd');

const p2pIframe = document.getElementById('p2p-iframe');
const sfuIframe = document.getElementById('sfu-iframe');
const c2cIframe = document.getElementById('c2c-iframe');
const broIframe = document.getElementById('bro-iframe');
const cmeIframe = document.getElementById('cme-iframe');
const lkIframe = document.getElementById('lk-iframe');
const rndIframe = document.getElementById('rnd-iframe');

const accountDiv = document.getElementById('accountDiv');
const accountClose = document.getElementById('account-close-btn');
const accountID = document.getElementById('account-id');
const accountEmail = document.getElementById('account-email');
const accountUsername = document.getElementById('account-username');
const accountCreatedAt = document.getElementById('account-created-at');
const accountUpdatedAt = document.getElementById('account-updated-at');
const accountServicesAllowed = document.getElementById('account-services-allowed');
const accountRoomsAllowed = document.getElementById('account-rooms-allowed');
const accountRole = document.getElementById('account-role');
const accountRoleIcon = document.getElementById('account-role-icon');
const accountDelete = document.getElementById('account-delete');
const accountChangePassword = document.getElementById('account-change-password');

const accountBillingSection = document.getElementById('accountBillingSection');
const accountPlan = document.getElementById('account-plan');
const accountSubStatus = document.getElementById('account-sub-status');
const accountRenewal = document.getElementById('account-renewal');
const accountRenewalField = document.getElementById('account-renewal-field');
const accountUpgradeSubscription = document.getElementById('account-upgrade-subscription');
const accountManageSubscription = document.getElementById('account-manage-subscription');

const settingsDiv = document.getElementById('settingsDiv');
const settingsClose = document.getElementById('settings-close-btn');

const addRowDiv = document.getElementById('addRowDiv');
const openAddBtn = document.getElementById('open-add-btn');
const closeAddBtn = document.getElementById('add-close-btn');
const panelBackdrop = document.getElementById('panelBackdrop');

const addType = document.getElementById('add-type');
const addTypeCards = document.getElementById('add-type-cards');
const addFormatSummaryValue = document.getElementById('add-format-summary-value');
const addTag = document.getElementById('add-tag');
const addEmail = document.getElementById('add-email');
const addPhone = document.getElementById('add-phone');
const addDate = document.getElementById('add-date');
const addTime = document.getElementById('add-time');
const addRoom = document.getElementById('add-room');
const genRoom = document.getElementById('gen-room');
const selRoom = document.getElementById('sel-room');
const selRoomDropdown = document.getElementById('sel-room-dropdown');
const addRowBtn = document.getElementById('add-row-btn');
const addrowLinkPreview = document.getElementById('addrow-link-preview');
const addrowLinkPreviewUrl = document.getElementById('addrow-link-preview-url');
const addrowLinkPreviewCopy = document.getElementById('addrow-link-preview-copy');

const refreshBtn = document.getElementById('refresh-page-btn');
const delAllBtn = document.getElementById('del-all-btn');
const btnRefreshStats = document.getElementById('btnRefreshStats');

const addUserDiv = document.getElementById('addUserDiv');
const openAddUserBtn = document.getElementById('open-add-user-btn');
const closeAddUserBtn = document.getElementById('add-user-close-btn');
const addUserUsername = document.getElementById('add-user-username');
const addUserEmail = document.getElementById('add-user-email');
const addUserPassword = document.getElementById('add-user-password');
const addUserGeneratePassword = document.getElementById('add-user-generate-password');
const addUserRooms = document.getElementById('add-user-rooms');
const addUserPlan = document.getElementById('add-user-plan');
const addUserExpiry = document.getElementById('add-user-expiry');
const addUserExpiryField = document.getElementById('add-user-expiry-field');
const addUserBtn = document.getElementById('add-user-btn');
const deleteUsersBtn = document.getElementById('delete-users-btn');
const refreshUsersBtn = document.getElementById('refresh-users-btn');
const exportUsersBtn = document.getElementById('export-users-btn');
const importUsersBtn = document.getElementById('import-users-btn');
const importUsersFile = document.getElementById('import-users-file');
const addRowFields = [addTag, addEmail, addDate, addTime, addRoom];
const addUserFields = [addUserUsername, addUserEmail, addUserPassword, addUserExpiry];
const USERS_BACKUP_MAX_BYTES = 20 * 1024 * 1024;

const myTable = document.getElementById('myTable');
const myTableBody = document.getElementById('myTableBody');

const DURATION_OPTIONS = [15, 30, 45, 60, 90, 120, 180, 240, 480];
const DEFAULT_DURATION_MIN = 30;
const ROOM_TYPE_LABELS = {
    P2P: t('client.smallMeeting'),
    SFU: t('client.largeMeeting'),
    C2C: t('client.oneToOneCall'),
    BRO: t('client.broadcast'),
    CME: t('client.directCall'),
    LK: t('client.proMeeting'),
};

const eventRoomTypeSelect = document.getElementById('event-room-type');
if (eventRoomTypeSelect) {
    [...eventRoomTypeSelect.options].forEach((option) => {
        const roomType = option.value;
        const label = ROOM_TYPE_LABELS[roomType];
        if (!label) return;
        option.value = roomType;
        option.textContent = `${roomType} - ${label}`;
    });
}

document.querySelectorAll('[data-room-type-label]').forEach((badge) => {
    badge.textContent = ROOM_TYPE_LABELS[badge.dataset.roomTypeLabel] || badge.dataset.roomTypeLabel;
});

const generatedTextAnimationFrames = new WeakMap();

function dropdownSearchRender(data, type) {
    if (type === 'filter' || type === 'search') {
        const match = data.match(/data-search="([^"]*)"/);
        if (match) return match[1];
    }
    return data;
}

// Search and sort user cells by the value they show, not by the HTML of their controls.
function userCellRender(data, type) {
    if (type !== 'filter' && type !== 'sort') return data;
    const attribute = (name) => data.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1];
    if (type === 'sort' && attribute('data-date') !== undefined) return attribute('data-date');
    return (
        attribute('data-search') ??
        attribute('value') ??
        data
            .replace(/<[^>]*>/g, ' ')
            .replace(/\s+/g, ' ')
            .trim()
    );
}

// Cards show the column name above each value.
function labelCardCells(row, cells) {
    cells.forEach(([className, label], index) => {
        const cell = row.cells[index];
        if (!cell) return;
        cell.classList.add(className);
        cell.dataset.label = label;
        const dropdown = cell.querySelector('.custom-dropdown');
        dropdown?.setAttribute('role', 'group');
        dropdown?.setAttribute('aria-label', label);
    });
}

const dataTableLanguage = {
    emptyTable: t('client.tableEmpty'),
    zeroRecords: t('client.tableNoMatches'),
    paginate: { previous: t('client.tablePrevious'), next: t('client.tableNext') },
};

// Fewer page numbers on phones, so that larger ones still fit on one line.
if (isMobile) $.fn.DataTable.ext.pager.numbers_length = 5;

// Rooms are sorted by the values of their fields: the cells hold HTML that starts with the room id.
$.fn.dataTable.ext.order['room-field'] = function (settings, column) {
    return this.api()
        .column(column, { order: 'index' })
        .nodes()
        .map((cell) => {
            const { value } = cell.querySelector('input');
            if (!cell.classList.contains('room-date-cell')) return value;
            return `${value} ${cell.parentNode.querySelector('.flatpickr-time').value}`;
        });
};

// Past rooms stay after the others in both directions, so the first page always shows meetings to join.
function compareRoomDates(a, b, direction) {
    const today = new Date().toISOString().split('T')[0];
    return (a < today) - (b < today) || direction * a.localeCompare(b);
}
$.fn.dataTable.ext.type.order['room-date-asc'] = (a, b) => compareRoomDates(a, b, 1);
$.fn.dataTable.ext.type.order['room-date-desc'] = (a, b) => compareRoomDates(a, b, -1);

const dataTable = $('#myTable').DataTable({
    language: dataTableLanguage,
    searching: true,
    paging: true,
    // 12 fills the last line of cards in 2, 3 or 4 columns
    pageLength: isMobile ? 10 : 12,
    lengthChange: false,
    pagingType: 'simple_numbers',
    info: false,
    autoWidth: false,
    order: [[4, 'asc']],
    createdRow(row) {
        labelCardCells(row, [
            ['room-type-cell', t('client.meetingType')],
            ['room-title-cell', t('client.meetingTitle')],
            ['room-email-cell', t('common.email')],
            ['room-phone-cell', t('client.phone')],
            ['room-date-cell', t('client.date')],
            ['room-time-cell', t('client.time')],
            ['room-duration-cell', t('common.duration')],
            ['room-name-cell', t('client.room')],
            ['recurring-cell', t('client.automation')],
            ['room-actions-cell', t('client.actions')],
        ]);

        // Shows the email, phone and room of the card.
        const toggle = document.createElement('button');
        toggle.type = 'button';
        toggle.className = 'room-details-toggle';
        toggle.setAttribute('aria-expanded', 'false');
        toggle.innerHTML = `${t('client.roomDetails')}<i class="uil uil-angle-down" aria-hidden="true"></i>`;
        toggle.addEventListener('click', () => toggleRoomDetails(row));
        row.querySelector('.room-title-cell').append(toggle);
    },
    columnDefs: [
        {
            targets: [0, 7],
            render: dropdownSearchRender,
        },
        {
            targets: [0, 1, 2, 3, 7],
            type: 'string',
            orderDataType: 'room-field',
        },
        {
            targets: 4,
            type: 'room-date',
            orderDataType: 'room-field',
        },
        {
            targets: 6,
            type: 'num',
            orderDataType: 'room-field',
        },
        {
            targets: [5, 8, 9],
            orderable: false,
            searchable: false,
        },
    ], // [MiroTalk, Tag, Email, Phone, Date, Time, Duration, Room, Recurring, Actions]
});

dataTable.on('draw', function () {
    initVisibleRowsFlatpickr();
    initVisibleRowsToolTips();
    initCustomDropdowns(myTable);
    updateRoomFilterCounts();
});

const usersDataTable = $('#usersTable').DataTable({
    language: dataTableLanguage,
    searching: true,
    paging: true,
    // 12 fills the last line of cards in 2, 3 or 4 columns
    pageLength: isMobile ? 10 : 12,
    lengthChange: false,
    pagingType: 'simple_numbers',
    info: false,
    autoWidth: false,
    order: [[8, 'desc']],
    createdRow(row) {
        labelCardCells(row, [
            ['user-name-cell', t('client.username')],
            ['user-email-cell', t('common.email')],
            ['user-role-cell', t('client.role')],
            ['user-services-cell', t('client.services')],
            ['user-rooms-cell', t('client.rooms')],
            ['user-active-cell', t('client.active')],
            ['user-2fa-cell', t('client.n2fa')],
            ['user-plan-cell', t('client.plan')],
            ['user-created-cell', t('client.created')],
            ['user-actions-cell', t('client.actions')],
        ]);
    },
    columnDefs: [
        {
            targets: [0, 1, 2, 3, 4, 5, 6, 7, 8],
            type: 'string',
            render: userCellRender,
        },
        {
            targets: 5,
            searchable: false,
        },
        {
            targets: 9,
            orderable: false,
            searchable: false,
        },
    ],
});

usersDataTable.on('draw', function () {
    initCustomDropdowns(document.getElementById('usersTable'));
});

const getMode = document.documentElement.dataset.theme;
const getStatus = window.localStorage.status;

if (getMode && getMode === 'dark') {
    body.classList.toggle('dark');
    topModeToggle.querySelector('i').className = 'uil uil-sun';
}
syncSidebarForViewport();

const toolTips = [
    { element: delAllBtn, text: t('client.deleteRooms'), position: 'top' },
    { element: refreshBtn, text: t('client.refreshRooms'), position: 'top' },
];

const tokens = {
    sfu: '',
    p2p: '',
    //...
};

let html = {
    about: {
        enabled: false,
        url: 'https://github.com/sponsors/miroslavpejic85',
    },
    support: {
        enabled: false,
        url: 'https://discord.gg/rgGYfeYW3N',
    },
    feedback: {
        enabled: false,
        url: 'https://mirotalk.questionpro.com/t/AUs7VZ9lb8',
    },
    profile: {
        enabled: false,
        url: 'https://www.linkedin.com/in/miroslav-pejic-976a07101/',
    },
    projects: false,
    //...
};

let config = {};

let user = {
    allowedRooms: ['*'],
    allowedRoomsALL: true,
    // In SaaS mode, premium features are reserved for admins and subscribed
    // plans. Computed in resolvePaidFeatureEligibility().
    canUsePaidFeatures: true,
};

let addDuration = document.getElementById('add-duration');
const ONBOARDING_CHECKLIST_SESSION_KEY = 'onboardingChecklistPending';

function getEnabledUrl(item) {
    return item?.enabled && typeof item.url === 'string' ? item.url.trim() : '';
}

$(document).ready(async function () {
    // Strip a forwarded plan (and the token of links made by older versions) from the URL
    if (window.location.search.includes('token=') || window.location.search.includes('plan=')) {
        window.history.replaceState({}, document.title, window.location.pathname);
    }

    // Check if OIDC is enabled and initialize accordingly
    try {
        const oidcStatus = await getOidcStatus();
        if (oidcStatus && oidcStatus.enabled) {
            isOidcMode = true;
            // In OIDC mode, fetch current user via /user/me to set userId
            const me = await userGetMe();
            if (me && me._id) {
                userId = me._id;
                window.sessionStorage.userId = me._id;
            }
            // Update logout link for OIDC
            if (topLogout) topLogout.setAttribute('href', '/logout');

            // Replace account icon with OIDC profile picture
            if (oidcStatus.picture) {
                const navAccLink = document.getElementById('navAcc');
                if (navAccLink) {
                    const icon = navAccLink.querySelector('i');
                    if (icon) {
                        icon.className = '';
                        icon.style.fontSize = '0';
                        const img = document.createElement('img');
                        img.src = oidcStatus.picture;
                        img.alt = oidcStatus.name || t('client.profile');
                        img.className = 'oidc-profile-img';
                        icon.appendChild(img);
                    }
                }
                const profileImg = myProfile?.querySelector('img');
                if (profileImg) {
                    profileImg.src = oidcStatus.picture;
                    profileImg.alt = oidcStatus.name || t('client.profile');
                }
                // Show profile image in Account panel
                const avatarSection = document.getElementById('accountAvatarSection');
                const avatarImg = document.getElementById('accountAvatarImg');
                const avatarName = document.getElementById('accountAvatarName');
                if (avatarSection && avatarImg) {
                    avatarImg.src = oidcStatus.picture;
                    avatarImg.alt = oidcStatus.name || t('client.profile');
                    if (avatarName && oidcStatus.name) avatarName.textContent = oidcStatus.name;
                    avatarSection.classList.remove('hidden');
                }
            }
        }
    } catch (err) {
        console.warn('OIDC status check:', err.message);
    }

    getConfig()
        .then((cfg) => {
            loadConfig(cfg);
            loadToolTip(toolTips);
            handleTokens(cfg);
            handleUserRoles();
            showWelcomeMessage();
            showPlanWelcome();
            loadDashboardStats();
            initFlatpickr();
        })
        .catch((err) => {
            openURL('/');
        });
});

function loadConfig(cfg) {
    config = cfg;
    html = cfg.HTML ? cfg.HTML : html;
    console.log('Config', config);
    const appName = config?.App?.Name || 'MiroTalk';
    const appLogo = config?.App?.Logo || '../Images/logo.png';
    const profileUrl = getEnabledUrl(html.profile);
    if (profileUrl) myProfile.setAttribute('href', profileUrl);
    repoP2P.setAttribute('href', config.MiroTalk.P2P.GitHub.Repo);
    starP2P.setAttribute('href', config.MiroTalk.P2P.GitHub.Star);
    shieldsP2P.setAttribute('src', config.MiroTalk.P2P.GitHub.Shields);
    repoSFU.setAttribute('href', config.MiroTalk.SFU.GitHub.Repo);
    starSFU.setAttribute('href', config.MiroTalk.SFU.GitHub.Star);
    shieldsSFU.setAttribute('src', config.MiroTalk.SFU.GitHub.Shields);
    repoC2C.setAttribute('href', config.MiroTalk.C2C.GitHub.Repo);
    starC2C.setAttribute('href', config.MiroTalk.C2C.GitHub.Star);
    shieldsC2C.setAttribute('src', config.MiroTalk.C2C.GitHub.Shields);
    repoBRO.setAttribute('href', config.MiroTalk.BRO.GitHub.Repo);
    starBRO.setAttribute('href', config.MiroTalk.BRO.GitHub.Star);
    shieldsBRO.setAttribute('src', config.MiroTalk.BRO.GitHub.Shields);
    if (config.MiroTalk.CME) {
        repoCME.setAttribute('href', config.MiroTalk.CME.GitHub.Repo);
        starCME.setAttribute('href', config.MiroTalk.CME.GitHub.Star);
        shieldsCME.setAttribute('src', config.MiroTalk.CME.GitHub.Shields);
    }
    if (config.MiroTalk.LK) {
        repoLK.setAttribute('href', config.MiroTalk.LK.GitHub.Repo);
        starLK.setAttribute('href', config.MiroTalk.LK.GitHub.Star);
        shieldsLK.setAttribute('src', config.MiroTalk.LK.GitHub.Shields);
    }
    if (config.MiroTalk.RND) {
        repoRND.setAttribute('href', config.MiroTalk.RND.GitHub.Repo);
        starRND.setAttribute('href', config.MiroTalk.RND.GitHub.Star);
        shieldsRND.setAttribute('src', config.MiroTalk.RND.GitHub.Shields);
    }
    p2pIframe.setAttribute('src', config.MiroTalk.P2P.Room);
    sfuIframe.setAttribute('src', config.MiroTalk.SFU.Room);
    c2cIframe.setAttribute('src', config.MiroTalk.C2C.Home);
    broIframe.setAttribute('src', config.MiroTalk.BRO.Home);
    if (config.MiroTalk.CME) {
        cmeIframe.setAttribute('src', config.MiroTalk.CME.Home);
    }
    if (config.MiroTalk.LK) {
        lkIframe.setAttribute('src', config.MiroTalk.LK.Home);
    }
    if (config.MiroTalk.RND) {
        rndIframe.setAttribute('src', config.MiroTalk.RND.Home);
    }
    navLogoImage.setAttribute('src', appLogo);
    navLogoLabel.textContent = appName;
    navP2PLabel.textContent = config.MiroTalk.P2P.Label || 'MiroTalk P2P';
    navSFULabel.textContent = config.MiroTalk.SFU.Label || 'MiroTalk SFU';
    navC2CLabel.textContent = config.MiroTalk.C2C.Label || 'MiroTalk C2C';
    navBROLabel.textContent = config.MiroTalk.BRO.Label || 'MiroTalk BRO';
    navCMELabel.textContent = config.MiroTalk.CME?.Label || 'MiroTalk CME';
    navLKLabel.textContent = config.MiroTalk.LK?.Label || 'MiroTalk LK';
    navRNDLabel.textContent = config.MiroTalk.RND?.Label || 'MiroTalk RND';
    rowAppName.textContent = appName;
    syncNavTooltips();
}

function handleTokens(cfg) {
    if (cfg.MiroTalk.SFU.Protected) {
        getTokenSFU()
            .then((token) => {
                tokens.sfu = token;
            })
            .catch((err) => {
                console.error('Token SFU error', err.message);
            });
    }
    //...
}

// Decide whether the current user may use paid features.
// Self-hosted (SAAS off) and admins are always allowed; otherwise an active
// paid subscription is required (demo/free accounts are nudged to /pricing).
function resolvePaidFeatureEligibility(role) {
    const saasEnabled = !!(config && config.SAAS && config.SAAS.enabled);
    if (!saasEnabled || role === 'admin') {
        user.canUsePaidFeatures = true;
        return;
    }
    // Non-admin in SaaS mode: gate on active subscription.
    user.canUsePaidFeatures = false;
    getBilling()
        .then((res) => {
            user.canUsePaidFeatures = !!(res && res.active);
        })
        .catch(() => {
            user.canUsePaidFeatures = false;
        })
        .finally(() => {
            document.getElementById('webhooks-premium-badge').hidden = user.canUsePaidFeatures;
        });
}

// One-time message set by the home page right after a self-hosted sign-up.
function showWelcomeMessage() {
    const message = window.sessionStorage.getItem('welcomeMessage');
    if (!message) return;
    window.sessionStorage.removeItem('welcomeMessage');
    popupMessage('success', tServerHtml(message));
}

// One-time welcome after the pricing page activates or upgrades a plan.
function showPlanWelcome() {
    if (!window.sessionStorage.getItem('planWelcome')) return;
    window.sessionStorage.removeItem('planWelcome');
    getBilling()
        .then((billing) => {
            if (!billing?.active) return;
            window.trackEvent?.('plan-activated', { plan: billing.subscriptionType || 'unknown' });
            const planName = {
                monthly: t('common.monthly'),
                yearly: t('common.annual'),
                lifetime: t('common.lifetime'),
            }[billing.subscriptionType];
            const miroTalk = config?.MiroTalk || {};
            const canCreateRoom = ['P2P', 'SFU', 'C2C', 'BRO'].some((type) => miroTalk[type]?.Visible);
            Swal.fire({
                position: 'top',
                icon: 'success',
                title: t('client.welcomeAboard'),
                html: `<p>${planName ? t('client.namedPlanActive', { plan: planName }) : t('client.planActive')}</p>${
                    canCreateRoom ? `<p>${t('client.createYourFirstRoomToStart')}</p>` : ''
                }`,
                showCancelButton: canCreateRoom,
                confirmButtonText: canCreateRoom
                    ? `<i class="uil uil-plus"></i> ${t('common.createARoom')}`
                    : t('client.getStarted'),
                cancelButtonText: t('client.later'),
                reverseButtons: true,
                showClass: { popup: 'animate__animated animate__fadeInDown' },
                hideClass: { popup: 'animate__animated animate__fadeOutUp' },
            }).then((result) => {
                if (canCreateRoom && result.isConfirmed) openAddBtn.click();
            });
        })
        .catch(() => {});
}

function consumeOnboardingChecklistFlag() {
    try {
        if (window.sessionStorage.getItem(ONBOARDING_CHECKLIST_SESSION_KEY) !== '1') return false;
        window.sessionStorage.removeItem(ONBOARDING_CHECKLIST_SESSION_KEY);
        return true;
    } catch (error) {
        console.warn('Unable to read onboarding checklist flag', error?.message || error);
        return false;
    }
}

async function getOnboardingChecklistState() {
    const [roomsResult, bookingResult, eventsResult] = await Promise.allSettled([
        roomFindBy(userId),
        bookingGetProfile(),
        eventList(),
    ]);

    if (roomsResult.status === 'rejected') {
        console.warn('[Onboarding] Rooms status unavailable', roomsResult.reason?.message || roomsResult.reason);
    }
    if (bookingResult.status === 'rejected') {
        console.warn('[Onboarding] Booking profile unavailable', bookingResult.reason?.message || bookingResult.reason);
    }
    if (eventsResult.status === 'rejected') {
        console.warn('[Onboarding] Events status unavailable', eventsResult.reason?.message || eventsResult.reason);
    }

    const rooms = roomsResult.status === 'fulfilled' && Array.isArray(roomsResult.value) ? roomsResult.value : [];
    const bookingProfile = bookingResult.status === 'fulfilled' ? bookingResult.value : null;
    const events = eventsResult.status === 'fulfilled' && Array.isArray(eventsResult.value) ? eventsResult.value : [];

    return {
        hasRoom: rooms.length > 0,
        hasBookingPage: !!(bookingProfile?.enabled && bookingProfile?.slug),
        hasEvent: events.length > 0,
    };
}

function buildOnboardingChecklistHtml(steps) {
    return `<div class="onboarding-checklist">
        <ul class="onboarding-checklist-list">
            ${steps
                .map(
                    (step) => `<li class="onboarding-checklist-item ${step.done ? 'is-done' : ''}">
                        <span class="onboarding-checklist-icon" aria-hidden="true"><i class="uil ${step.done ? 'uil-check-circle' : 'uil-circle'}"></i></span>
                        <div>
                            <strong>${escapeHtml(step.title)}</strong>
                            <small>${escapeHtml(step.description)}</small>
                        </div>
                        <span class="onboarding-checklist-state">${escapeHtml(step.done ? t('common.on') : t('common.off'))}</span>
                    </li>`
                )
                .join('')}
        </ul>
    </div>`;
}

function showSignupOnboardingChecklist() {
    if (!consumeOnboardingChecklistFlag()) return;

    getOnboardingChecklistState()
        .then((state) => {
            const steps = [
                {
                    done: state.hasRoom,
                    title: t('common.createARoom'),
                    description: t('client.createYourFirstRoomToStart'),
                    actionLabel: t('common.createARoom'),
                    action: () => {
                        navDash.click();
                        openAddBtn.click();
                    },
                },
                {
                    done: state.hasBookingPage,
                    title: t('client.bookingPage'),
                    description: t('client.acceptReservationsCreateMeetingRoomsAnd'),
                    actionLabel: t('client.availability'),
                    action: () => {
                        navAvailability.click();
                    },
                },
                {
                    done: state.hasEvent,
                    title: t('common.createEvent'),
                    description: t('client.publishEventPagesAndConnectThem'),
                    actionLabel: t('client.newEvent'),
                    action: () => {
                        navEvents.click();
                    },
                },
            ];
            const nextStep = steps.find((step) => !step.done);

            Swal.fire({
                position: 'top',
                icon: 'info',
                title: t('client.welcomeAboard'),
                html: buildOnboardingChecklistHtml(steps),
                showDenyButton: !!nextStep,
                denyButtonText: nextStep
                    ? `<i class="uil uil-arrow-right"></i> ${t('client.getStarted')} · ${nextStep.actionLabel}`
                    : '',
                confirmButtonText: nextStep ? t('client.later') : t('common.ok'),
                reverseButtons: true,
                showClass: { popup: 'animate__animated animate__fadeInDown' },
                hideClass: { popup: 'animate__animated animate__fadeOutUp' },
            }).then((result) => {
                if (result.isDenied && nextStep) nextStep.action();
            });
        })
        .catch((error) => {
            console.error('[Onboarding] Unable to open checklist', error);
        });
}

function showDemoAccountPrompt(currentUser) {
    const promptKey = 'demoAccountPromptShown';
    if (isOidcMode) return;

    userDemoConfig()
        .then((demo) => {
            const isDemoUser =
                demo?.enabled &&
                currentUser?.email?.toLowerCase() === demo.email?.toLowerCase() &&
                currentUser?.username === demo.username;

            if (!isDemoUser) return;

            demoBadge.hidden = false;
            if (localStorage.getItem(promptKey)) return;

            localStorage.setItem(promptKey, 'true');
            Swal.fire({
                icon: 'info',
                title: t('client.youAreExploringASharedDashboard'),
                html: `
                    <p>${t('client.thisLiveDemoIsOpenTo')}</p>
                    <p><strong>${t('client.createYourOwnAccountForA')}</strong></p>
                `,
                confirmButtonText: config?.SAAS?.enabled
                    ? t('client.createMyAccount')
                    : t('client.createMyFreeAccount'),
                cancelButtonText: t('client.continueExploring'),
                showCancelButton: true,
                reverseButtons: true,
                allowOutsideClick: false,
                customClass: {
                    actions: 'demo-account-actions',
                    confirmButton: 'demo-account-button',
                    cancelButton: 'demo-account-button',
                },
                showClass: { popup: 'animate__animated animate__fadeInDown' },
                hideClass: { popup: 'animate__animated animate__fadeOutUp' },
            }).then((result) => {
                if (result.isConfirmed) openURL('/?signup=1');
            });
        })
        .catch((err) => console.warn('[API] - DEMO CONFIG unavailable', err?.message));
}

function handleUserRoles() {
    userGetMe()
        .then((res) => {
            console.log('[API] - USER ROLES GET RESPONSE', res);
            if (res.message) {
                popupMessage('warning', tServer(res.message));
            } else {
                userId = res._id;
                window.sessionStorage.userId = res._id;
                const { role, allow, allowedRooms } = res;
                user.role = role;
                user.allowedRooms = allowedRooms;
                user.allowedRoomsALL = allowedRooms.includes('*');
                resolvePaidFeatureEligibility(role);
                showDemoAccountPrompt(res);
                elemDisplay(addRoom, user.allowedRoomsALL);
                elemDisplay(genRoom, user.allowedRoomsALL);
                elemDisplay(selRoomDropdown, !user.allowedRoomsALL);
                if (!user.allowedRoomsALL) {
                    const optionsContainer = selRoomDropdown.querySelector('.custom-dropdown-options');
                    optionsContainer.innerHTML = '';
                    user.allowedRooms.forEach((room, i) => {
                        const div = document.createElement('div');
                        div.className = 'custom-dropdown-option' + (i === 0 ? ' selected' : '');
                        div.dataset.value = room;
                        div.textContent = room;
                        optionsContainer.appendChild(div);
                    });
                    if (user.allowedRooms.length > 0) {
                        selRoom.value = user.allowedRooms[0];
                        selRoomDropdown.querySelector('.custom-dropdown-value').textContent = user.allowedRooms[0];
                    }
                    selRoomDropdown.classList.remove('cd-ready');
                    initCustomDropdowns(selRoomDropdown.parentElement);
                }
                if (role == 'admin') {
                    elemDisplay(navUsers, true);
                    elemDisplay(navP2P, true);
                    elemDisplay(navSFU, true);
                    elemDisplay(navC2C, true);
                    elemDisplay(navBRO, true);

                    navUsers.click();

                    config.MiroTalk.P2P.Visible = true;
                    config.MiroTalk.SFU.Visible = true;
                    config.MiroTalk.C2C.Visible = true;
                    config.MiroTalk.BRO.Visible = true;
                } else {
                    navDash.click();

                    const allowP2P = config.MiroTalk.P2P.Visible && (allow.includes('P2P') || allow.includes('ALL'));
                    const allowSFU = config.MiroTalk.SFU.Visible && (allow.includes('SFU') || allow.includes('ALL'));
                    const allowC2C = config.MiroTalk.C2C.Visible && (allow.includes('C2C') || allow.includes('ALL'));
                    const allowBRO = config.MiroTalk.BRO.Visible && (allow.includes('BRO') || allow.includes('ALL'));

                    elemDisplay(navP2P, allowP2P);
                    elemDisplay(navSFU, allowSFU);
                    elemDisplay(navC2C, allowC2C);
                    elemDisplay(navBRO, allowBRO);
                }
            }
            toggleElements();
            hideElements();
            showDataTable();
            pageLoadingOverlay.hidden = true;
            window.handleCalendarRedirect?.();
            showSignupOnboardingChecklist();
        })
        .catch((err) => {
            pageLoadingOverlay.hidden = true;
            console.error('[API] - USER ROLES GET ERROR', err);
            popupMessage('error', t('client.userRolesGetErrorMessage', { message: tServer(err.message) }));
        });
}

function toggleElements() {
    elemDisplay(navP2P, config.MiroTalk.P2P.Visible);
    elemDisplay(navSFU, config.MiroTalk.SFU.Visible);
    elemDisplay(navC2C, config.MiroTalk.C2C.Visible);
    elemDisplay(navBRO, config.MiroTalk.BRO.Visible);
    elemDisplay(navCME, config.MiroTalk.CME?.Visible);
    elemDisplay(navLK, config.MiroTalk.LK?.Visible);
    elemDisplay(navRND, config.MiroTalk.RND?.Visible);
    elemDisplay(boxP2P, config.MiroTalk.P2P.GitHub.Visible);
    elemDisplay(boxSFU, config.MiroTalk.SFU.GitHub.Visible);
    elemDisplay(boxC2C, config.MiroTalk.C2C.GitHub.Visible);
    elemDisplay(boxBRO, config.MiroTalk.BRO.GitHub.Visible);
    elemDisplay(boxCME, config.MiroTalk.CME?.GitHub?.Visible);
    elemDisplay(boxLK, config.MiroTalk.LK?.GitHub?.Visible);
    elemDisplay(boxRND, config.MiroTalk.RND?.GitHub?.Visible);
    if (
        !config.MiroTalk.P2P.Visible &&
        !config.MiroTalk.SFU.Visible &&
        !config.MiroTalk.C2C.Visible &&
        !config.MiroTalk.BRO.Visible
    ) {
        elemDisplay(openAddBtn, false);
        elemDisplay(delAllBtn, false);
        elemDisplay(refreshBtn, false);
    }
    if (
        !config.MiroTalk.P2P.GitHub.Visible &&
        !config.MiroTalk.SFU.GitHub.Visible &&
        !config.MiroTalk.C2C.GitHub.Visible &&
        !config.MiroTalk.BRO.GitHub.Visible &&
        !config.MiroTalk.CME?.GitHub?.Visible &&
        !config.MiroTalk.LK?.GitHub?.Visible &&
        !config.MiroTalk.RND?.GitHub?.Visible
    ) {
        elemDisplay(boxesDS, false);
        elemDisplay(statsProjectsSection, false);
    }
    const serviceCards = addTypeCards.querySelectorAll('.service-card');
    serviceCards.forEach((card) => {
        const val = card.dataset.value;
        if (val === 'P2P' && !config.MiroTalk.P2P.Visible) card.remove();
        else if (val === 'SFU' && !config.MiroTalk.SFU.Visible) card.remove();
        else if (val === 'C2C' && !config.MiroTalk.C2C.Visible) card.remove();
        else if (val === 'BRO' && !config.MiroTalk.BRO.Visible) card.remove();
        else if (val === 'CME' && !config.MiroTalk.CME?.Visible) card.remove();
        else if (val === 'LK' && !config.MiroTalk.LK?.Visible) card.remove();
    });
    const remaining = addTypeCards.querySelectorAll('.service-card');
    remaining.forEach((c, i) => {
        c.classList.toggle('selected', i === 0);
        c.setAttribute('aria-checked', i === 0 ? 'true' : 'false');
        c.setAttribute('tabindex', i === 0 ? '0' : '-1');
    });
    if (remaining[0]) {
        addType.value = remaining[0].dataset.value;
        updateRoomLinkPreview();
    }
}

function hideElements() {
    const aboutEnabled = Boolean(getEnabledUrl(html.about));
    const supportEnabled = Boolean(getEnabledUrl(html.support));
    const feedbackEnabled = Boolean(getEnabledUrl(html.feedback));
    const profileEnabled = Boolean(getEnabledUrl(html.profile));
    if (!html.projects) {
        elemDisplay(boxesDS, false);
        elemDisplay(statsProjectsSection, false);
    }
    elemDisplay(myProfile, profileEnabled);
    elemDisplay(navAbout, aboutEnabled);
    elemDisplay(navSup, supportEnabled);
    elemDisplay(navFeedback, feedbackEnabled);
    elemDisplay(navResources, aboutEnabled || supportEnabled || feedbackEnabled);
    //...
}

const toggleCheckbox = modeToggle.querySelector('.toggle-checkbox');
if (body.classList.contains('dark')) toggleCheckbox.checked = true;

toggleCheckbox.addEventListener('change', () => {
    body.classList.toggle('dark');
    const isDark = body.classList.contains('dark');
    window.localStorage.mode = isDark ? 'dark' : 'light';
    topModeToggle.querySelector('i').className = isDark ? 'uil uil-sun' : 'uil uil-moon';
    updateFlatpickrTheme();
});

topModeToggle.addEventListener('click', () => {
    body.classList.toggle('dark');
    const isDark = body.classList.contains('dark');
    window.localStorage.mode = isDark ? 'dark' : 'light';
    toggleCheckbox.checked = isDark;
    topModeToggle.querySelector('i').className = isDark ? 'uil uil-sun' : 'uil uil-moon';
    updateFlatpickrTheme();
});

topLogout?.addEventListener('click', (e) => {
    e.preventDefault();
    confirmLogout(topLogout.getAttribute('href') || '/logout');
});

function confirmLogout(logoutUrl) {
    Swal.fire({
        position: 'top',
        icon: 'question',
        title: t('common.logOut'),
        text: t('client.areYouSureYouWantTo'),
        showCancelButton: true,
        showCloseButton: true,
        focusCancel: true,
        reverseButtons: true,
        confirmButtonText: t('common.logOut'),
        cancelButtonText: t('common.cancel'),
        showClass: { popup: 'animate__animated animate__fadeInDown' },
        hideClass: { popup: 'animate__animated animate__fadeOutUp' },
    }).then((result) => {
        if (result.isConfirmed) logout(logoutUrl);
    });
}

function logout(logoutUrl = '/logout') {
    clearStoredSession();
    openURL(logoutUrl);
}

sidebarToggle.addEventListener('click', () => {
    if (compactSidebarQuery.matches) {
        sidebar.classList.toggle('open');
    } else {
        sidebar.classList.toggle('close');
    }
    updateSidebarExpandedState();
    if (!mobileSidebarQuery.matches) {
        window.localStorage.status = isSidebarExpanded() ? 'open' : 'close';
    }
});

function isSidebarExpanded() {
    return compactSidebarQuery.matches ? sidebar.classList.contains('open') : !sidebar.classList.contains('close');
}

function updateSidebarExpandedState() {
    const isExpanded = isSidebarExpanded();
    const isMobileNavigation = mobileSidebarQuery.matches;
    sidebarToggle.setAttribute('aria-expanded', String(isExpanded));
    sidebar.inert = isMobileNavigation && !isExpanded;
    if (isMobileNavigation && !isExpanded) {
        sidebar.setAttribute('aria-hidden', 'true');
    } else {
        sidebar.removeAttribute('aria-hidden');
    }
    syncNavTooltips();
}

// Icon-only (collapsed) navigation shows each item's label as a tooltip.
function syncNavTooltips() {
    const showTooltips = !isSidebarExpanded() && !mobileSidebarQuery.matches;
    sidebar.querySelectorAll('.menu-items li button').forEach((button) => {
        const label = button.querySelector('.link-name')?.textContent.trim();
        if (showTooltips && label) {
            button.dataset.tippyPlacement = 'right';
            button.dataset.tippyContent = label;
        } else {
            delete button.dataset.tippyContent;
        }
    });
}

function closeMobileNavigation(restoreFocus = false) {
    if (!mobileSidebarQuery.matches || !sidebar.classList.contains('open')) return;
    sidebar.classList.remove('open');
    updateSidebarExpandedState();
    if (restoreFocus) sidebarToggle.focus();
}

function syncSidebarForViewport() {
    sidebar.classList.remove('close', 'open');
    if (!mobileSidebarQuery.matches) {
        const stateClass = compactSidebarQuery.matches ? 'open' : 'close';
        const stateValue = compactSidebarQuery.matches ? 'open' : 'close';
        sidebar.classList.toggle(stateClass, window.localStorage.status === stateValue);
    }
    updateSidebarExpandedState();
}

mobileNavBackdrop.addEventListener('click', () => closeMobileNavigation(true));
document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') closeMobileNavigation(true);
});
mobileSidebarQuery.addEventListener('change', syncSidebarForViewport);
compactSidebarQuery.addEventListener('change', syncSidebarForViewport);
window.addEventListener('resize', updateSidebarExpandedState);

// Custom dropdown helpers
function buildCustomDropdownHTML(id, options, selectedValue, translate, disabled) {
    const noTranslate = translate === false ? ' translate="no"' : '';
    const disabledClass = disabled ? ' cd-disabled' : '';
    const selectedLabel = escapeHtml(
        (options.find((o) => o.value === selectedValue) || options[0] || { label: '' }).label
    );
    let optionsHTML = '';
    options.forEach((o) => {
        const sel = o.value === selectedValue ? ' selected' : '';
        optionsHTML += `<div class="custom-dropdown-option${sel}" data-value="${escapeHtml(o.value)}"${noTranslate} role="option">${escapeHtml(o.label)}</div>`;
    });
    return (
        `<span data-search="${selectedLabel}">` +
        `<div class="custom-dropdown${disabledClass}" data-dropdown-id="${id}">` +
        `<div class="custom-dropdown-trigger" tabindex="0" role="button" aria-haspopup="listbox" aria-expanded="false">` +
        `<span class="custom-dropdown-value"${noTranslate}>${selectedLabel}</span>` +
        `<i class="uil uil-angle-down custom-dropdown-arrow"></i>` +
        `</div>` +
        `<div class="custom-dropdown-options" role="listbox">${optionsHTML}</div>` +
        `<input type="hidden" id="${id}" value="${escapeHtml(selectedValue)}" />` +
        `</div>` +
        `</span>`
    );
}

function positionDropdownOptions(dd) {
    const trigger = dd.querySelector('.custom-dropdown-trigger');
    const opts = dd.querySelector('.custom-dropdown-options');
    const rect = trigger.getBoundingClientRect();
    opts.style.left = rect.left + 'px';
    opts.style.width = rect.width + 'px';
    const spaceBelow = window.innerHeight - rect.bottom;
    if (spaceBelow < 210) {
        opts.style.top = '';
        opts.style.bottom = window.innerHeight - rect.top + 4 + 'px';
    } else {
        opts.style.top = rect.bottom + 4 + 'px';
        opts.style.bottom = '';
    }
}

function initCustomDropdowns(container) {
    const root = container || document;
    root.querySelectorAll('.custom-dropdown:not(.cd-ready)').forEach((dd) => {
        dd.classList.add('cd-ready');
        if (dd.classList.contains('cd-disabled')) return;
        const trigger = dd.querySelector('.custom-dropdown-trigger');
        const selectOption = (opt) => {
            dd.querySelectorAll('.custom-dropdown-option').forEach((o) => o.classList.remove('selected'));
            opt.classList.add('selected');
            const hidden = dd.querySelector('input[type="hidden"]');
            if (hidden && hidden.value !== opt.dataset.value) {
                hidden.value = opt.dataset.value;
                hidden.dispatchEvent(new Event('change', { bubbles: true }));
            }
            dd.querySelector('.custom-dropdown-value').textContent = opt.textContent;
            const searchWrapper = dd.closest('[data-search]');
            if (searchWrapper) searchWrapper.dataset.search = opt.textContent;
            const roomTypeControl = dd.closest('.room-type-control');
            if (roomTypeControl) {
                const intent = ROOM_TYPE_LABELS[opt.dataset.value] || opt.textContent;
                roomTypeControl.querySelector('.room-type-intent').textContent = intent;
                roomTypeControl.dataset.tippyContent = `${opt.dataset.value} - ${intent}`;
            }
            dd.classList.remove('open');
            trigger.setAttribute('aria-expanded', 'false');
            trigger.focus();
        };
        trigger.addEventListener('click', () => {
            dd.classList.toggle('open');
            trigger.setAttribute('aria-expanded', dd.classList.contains('open') ? 'true' : 'false');
            if (dd.classList.contains('open')) positionDropdownOptions(dd);
        });
        trigger.addEventListener('keydown', (e) => {
            const opts = [...dd.querySelectorAll('.custom-dropdown-option')];
            if (!opts.length) return;
            if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                if (!dd.classList.contains('open')) {
                    dd.classList.add('open');
                    trigger.setAttribute('aria-expanded', 'true');
                    positionDropdownOptions(dd);
                    const cur = dd.querySelector('.custom-dropdown-option.selected') || opts[0];
                    cur.classList.add('focused');
                } else {
                    const focused = dd.querySelector('.custom-dropdown-option.focused');
                    if (focused) selectOption(focused);
                }
            } else if (e.key === 'Escape') {
                // Closes the list only, not the panel around it
                if (dd.classList.contains('open')) e.stopPropagation();
                dd.classList.remove('open');
                trigger.setAttribute('aria-expanded', 'false');
                opts.forEach((o) => o.classList.remove('focused'));
            } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault();
                if (!dd.classList.contains('open')) {
                    dd.classList.add('open');
                    trigger.setAttribute('aria-expanded', 'true');
                    positionDropdownOptions(dd);
                }
                const focused = dd.querySelector('.custom-dropdown-option.focused');
                let idx = focused ? opts.indexOf(focused) : -1;
                opts.forEach((o) => o.classList.remove('focused'));
                idx = e.key === 'ArrowDown' ? Math.min(idx + 1, opts.length - 1) : Math.max(idx - 1, 0);
                opts[idx].classList.add('focused');
                opts[idx].scrollIntoView({ block: 'nearest' });
            }
        });
        dd.querySelectorAll('.custom-dropdown-option').forEach((opt) => {
            opt.addEventListener('click', () => selectOption(opt));
        });
    });
}

document.addEventListener('click', (e) => {
    document.querySelectorAll('.custom-dropdown.open').forEach((dd) => {
        if (!dd.contains(e.target)) {
            dd.classList.remove('open');
            const trigger = dd.querySelector('.custom-dropdown-trigger');
            if (trigger) trigger.setAttribute('aria-expanded', 'false');
            dd.querySelectorAll('.custom-dropdown-option.focused').forEach((o) => o.classList.remove('focused'));
        }
    });
});

// Button loading state helpers
function btnLoading(btn, label) {
    btn._origHTML = btn.innerHTML;
    btn._origOnclick = btn.getAttribute('onclick');
    btn.disabled = true;
    if (btn.classList.contains('action-icon')) {
        // Store original classes and swap icon class for spinner
        btn._origClass = btn.className;
        btn.className = 'action-icon loading';
        btn.removeAttribute('onclick');
        btn.style.pointerEvents = 'none';
        btn.innerHTML = '<span class="btn-spinner"></span>';
    } else {
        btn.innerHTML = `<span class="btn-spinner"></span> ${label || t('client.loading')}`;
    }
}

function btnReset(btn) {
    btn.disabled = false;
    if (btn._origClass) {
        btn.className = btn._origClass;
        btn._origClass = null;
    }
    if (btn._origOnclick) {
        btn.setAttribute('onclick', btn._origOnclick);
        btn._origOnclick = null;
    }
    btn.style.pointerEvents = '';
    if (btn._origHTML != null) btn.innerHTML = btn._origHTML;
}

// Row flash feedback
function flashRow(row, color = 'rgba(76, 175, 80, 0.15)') {
    if (!row) return;
    row.style.transition = 'background-color 0.3s';
    row.style.backgroundColor = color;
    setTimeout(() => {
        row.style.backgroundColor = '';
    }, 1500);
}

initCustomDropdowns();

// Compact human-readable duration string ("45m", "1h", "1h 30m").
function formatDurationLabel(minutes) {
    const m = Number(minutes);
    if (!Number.isFinite(m) || m <= 0) return '';
    const hours = Math.floor(m / 60);
    const mins = Math.round(m % 60);
    const parts = [];
    if (hours > 0) parts.push(t('common.hoursShort', { value: hours }));
    if (mins > 0) parts.push(t('common.minutesShort', { value: mins }));
    return parts.join(' ') || t('common.minutesShort', { value: m });
}

function buildDurationDropdownOptions(value) {
    const current = Number.isFinite(Number(value)) ? Number(value) : DEFAULT_DURATION_MIN;
    const list = DURATION_OPTIONS.includes(current) ? DURATION_OPTIONS : [current, ...DURATION_OPTIONS];
    return list.map((m) => ({ value: String(m), label: formatDurationLabel(m) }));
}

function buildDurationSelectHTML(id, value, isPast) {
    const current = Number.isFinite(Number(value)) ? Number(value) : DEFAULT_DURATION_MIN;
    return buildCustomDropdownHTML(id, buildDurationDropdownOptions(current), String(current), false, !!isPast);
}

(function initAddDurationDropdown() {
    const wrap = document.getElementById('add-duration-wrap');
    if (!wrap) return;
    wrap.innerHTML = buildCustomDropdownHTML(
        'add-duration',
        buildDurationDropdownOptions(DEFAULT_DURATION_MIN),
        String(DEFAULT_DURATION_MIN),
        false,
        false
    );
    initCustomDropdowns(wrap);
    addDuration = document.getElementById('add-duration');
})();

navOverview.addEventListener('click', () => {
    navShow([dsOverview], navOverview);
    loadDashboardStats();
});

navDash.addEventListener('click', () => {
    navShow([dsRooms], navDash);
    // The first load happens at startup, once the user's services are known.
    if (roomsRequested) loadRooms({ keepUnsaved: true }).catch(showRoomsLoadError);
});

navAvailability.addEventListener('click', () => {
    navShow([dsAvailability], navAvailability);
    window.loadBookingAvailability?.();
});

navEvents.addEventListener('click', () => {
    navShow([dsEvents], navEvents);
    window.loadEvents?.();
});

navUsers.addEventListener('click', () => {
    navShow([dsUsers], navUsers);
    loadUsers();
});

navP2P.addEventListener('click', () => {
    navShow([p2p], navP2P);
    //p2pIframe.setAttribute('src', config.MiroTalk.P2P.Room);
});

navSFU.addEventListener('click', () => {
    navShow([sfu], navSFU);
    //sfuIframe.setAttribute('src', config.MiroTalk.SFU.Room);
});

navC2C.addEventListener('click', () => {
    navShow([c2c], navC2C);
    //c2cIframe.setAttribute('src', config.MiroTalk.C2C.Home);
});

navBRO.addEventListener('click', () => {
    navShow([bro], navBRO);
    //broIframe.setAttribute('src', config.MiroTalk.BRO.Home);
});

navCME.addEventListener('click', () => {
    navShow([cme], navCME);
    //cmeIframe.setAttribute('src', config.MiroTalk.CME.Home);
});

navLK.addEventListener('click', () => {
    navShow([lk], navLK);
});

navRND.addEventListener('click', () => {
    navShow([rnd], navRND);
});

navAbout.addEventListener('click', () => {
    const aboutUrl = getEnabledUrl(html.about);
    if (aboutUrl) openURL(aboutUrl, true);
});

navSup.addEventListener('click', () => {
    const supportUrl = getEnabledUrl(html.support);
    if (supportUrl) openURL(supportUrl, true);
});

navFeedback.addEventListener('click', () => {
    const feedbackUrl = getEnabledUrl(html.feedback);
    if (feedbackUrl) openURL(feedbackUrl, true);
});

navAcc.addEventListener('click', () => {
    getMyAccount();
});

navSet.addEventListener('click', () => {
    toggleSettings();
});

openAddBtn.addEventListener('click', () => {
    resetFormValues();
    toggleAddRows();
});
document.getElementById('empty-add-room').addEventListener('click', () => openAddBtn.click());
closeAddBtn.addEventListener('click', () => {
    toggleAddRows();
});
addRowDiv.addEventListener('submit', (e) => {
    e.preventDefault();
    addRow();
});
genRoom.addEventListener('click', (e) => {
    e.preventDefault();
    setFieldError(addRoom);
    animateGeneratedText({
        input: addRoom,
        trigger: genRoom,
        value: getUUID4(),
        alphabet: '0123456789abcdef',
        blockedButton: addRowBtn,
        onComplete: updateRoomLinkPreview,
    });
});

refreshBtn.addEventListener('click', () => {
    refreshPage();
});

btnRefreshStats.addEventListener('click', async () => {
    btnRefreshStats.classList.add('spinning');
    btnRefreshStats.disabled = true;
    const loaded = await loadDashboardStats();
    btnRefreshStats.disabled = false;
    btnRefreshStats.classList.remove('spinning');
    if (!loaded) popupMessage('error', t('client.unableToRefreshTheStatistics'));
});

delAllBtn.addEventListener('click', () => {
    delAllRows();
});

accountClose.addEventListener('click', () => {
    toggleAccount();
});
accountDelete.addEventListener('click', () => {
    delMyAccount();
});
accountChangePassword.addEventListener('click', () => {
    changeMyPassword();
});
accountUpgradeSubscription.addEventListener('click', () => {
    openURL('/pricing');
});
accountManageSubscription.addEventListener('click', () => {
    manageSubscription();
});

addUserGeneratePassword.addEventListener('click', () => {
    setFieldError(addUserPassword);
    animateGeneratedText({
        input: addUserPassword,
        trigger: addUserGeneratePassword,
        value: generateRandomPassword(),
        alphabet: 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!,%&@#$^*?_~',
        blockedButton: addUserBtn,
    });
});

settingsClose.addEventListener('click', () => {
    toggleSettings();
});

openAddUserBtn.addEventListener('click', () => {
    resetAddUserForm();
    toggleAddUserPanel();
});
closeAddUserBtn.addEventListener('click', () => {
    toggleAddUserPanel();
});
addUserDiv.addEventListener('submit', (e) => {
    e.preventDefault();
    createUser();
});
addUserPlan.addEventListener('change', () => {
    const requiresExpiry = ['monthly', 'yearly'].includes(addUserPlan.value);
    addUserExpiryField.classList.toggle('hidden', !requiresExpiry);
    addUserExpiry.required = requiresExpiry;
    if (!requiresExpiry) addUserExpiry.value = '';
    setFieldError(addUserExpiry);
});
refreshUsersBtn.addEventListener('click', () => {
    loadUsers();
    popupMessage('toast', t('client.usersRefreshed'));
});
deleteUsersBtn.addEventListener('click', () => {
    deleteRegularUsers();
});
exportUsersBtn.addEventListener('click', () => {
    exportUsers();
});
importUsersBtn.addEventListener('click', () => {
    importUsersFile.value = '';
    importUsersFile.click();
});
importUsersFile.addEventListener('change', () => {
    const file = importUsersFile.files?.[0];
    if (file) importUsersBackup(file);
});

document.getElementById('usersSearchInput').addEventListener('input', function () {
    usersDataTable.search(this.value).draw();
});

const svcCardsContainer = document.getElementById('add-user-svc-cards');

function getAddUserSvcCards() {
    return svcCardsContainer ? [...svcCardsContainer.querySelectorAll('.service-card')] : [];
}

function setSvcCardSelected(card, selected) {
    card.classList.toggle('selected', selected);
    card.setAttribute('aria-checked', selected ? 'true' : 'false');
}

function getSelectedSvcValues() {
    return getAddUserSvcCards()
        .filter((c) => c.classList.contains('selected'))
        .map((c) => c.dataset.value);
}

function resetAddUserSvcCards() {
    getAddUserSvcCards().forEach((c, i) => {
        const isAll = c.dataset.value === 'ALL';
        setSvcCardSelected(c, isAll);
        c.setAttribute('tabindex', isAll ? '0' : '-1');
    });
}

if (svcCardsContainer) {
    const toggleSvcCard = (card) => {
        const value = card.dataset.value;
        const cards = getAddUserSvcCards();
        const allCard = cards.find((c) => c.dataset.value === 'ALL');
        const individualCards = cards.filter((c) => c.dataset.value !== 'ALL');

        if (value === 'ALL') {
            // ALL toggles on; turns off individuals
            setSvcCardSelected(allCard, true);
            individualCards.forEach((c) => setSvcCardSelected(c, false));
        } else {
            // Toggle individual; turn off ALL when any individual is selected
            const nowSelected = !card.classList.contains('selected');
            setSvcCardSelected(card, nowSelected);
            if (nowSelected) {
                setSvcCardSelected(allCard, false);
            }
            // If no individuals selected, fall back to ALL
            if (!individualCards.some((c) => c.classList.contains('selected'))) {
                setSvcCardSelected(allCard, true);
            }
        }
    };

    svcCardsContainer.addEventListener('click', (e) => {
        const card = e.target.closest('.service-card');
        if (card) toggleSvcCard(card);
    });

    svcCardsContainer.addEventListener('keydown', (e) => {
        const cards = getAddUserSvcCards();
        if (!cards.length) return;
        const current = document.activeElement.closest('.service-card');

        if (e.key === ' ' || e.key === 'Enter') {
            if (current) {
                e.preventDefault();
                toggleSvcCard(current);
            }
            return;
        }

        if (!['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
        let idx = cards.indexOf(current);
        if (idx < 0) idx = 0;
        if (e.key === 'Home') idx = 0;
        else if (e.key === 'End') idx = cards.length - 1;
        else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') idx = (idx + 1) % cards.length;
        else idx = (idx - 1 + cards.length) % cards.length;
        e.preventDefault();
        cards.forEach((c, i) => c.setAttribute('tabindex', i === idx ? '0' : '-1'));
        cards[idx].focus();
    });
}

function navShow(elements = [], activeNav = null) {
    const iframeView = elements.some((element) => element.classList.contains('dash-iframe'));
    document.querySelector('.dashboard').classList.toggle('iframe-view', iframeView);
    elemDisplay(dsOverview, false);
    elemDisplay(dsRooms, false);
    elemDisplay(dsAvailability, false);
    elemDisplay(dsEvents, false);
    elemDisplay(dsUsers, false);
    elemDisplay(p2p, false);
    elemDisplay(sfu, false);
    elemDisplay(c2c, false);
    elemDisplay(bro, false);
    elemDisplay(cme, false);
    elemDisplay(lk, false);
    elemDisplay(rnd, false);
    elements.forEach((element, i) => {
        element.style.display = 'block';
    });
    document.querySelectorAll('.nav-links li button').forEach((button) => {
        button.classList.remove('active');
        button.removeAttribute('aria-current');
    });
    if (activeNav) {
        activeNav.classList.add('active');
        activeNav.setAttribute('aria-current', 'page');
    }
    closeMobileNavigation();
}

document.getElementById('myInput').addEventListener('keyup', function () {
    dataTable.search(this.value).draw();
});

// Touch devices keep the focus off the fields, so the keyboard does not cover the form before it is read.
function getPanelFocus(field, closeButton) {
    return window.matchMedia('(pointer: coarse)').matches ? closeButton : field;
}

function toggleAddRows() {
    togglePanel(addRowDiv, getPanelFocus(addTag, closeAddBtn));
}

function toggleAccount() {
    togglePanel(accountDiv, accountClose);
}

function toggleSettings() {
    togglePanel(settingsDiv, settingsClose);
}

function toggleAddUserPanel() {
    togglePanel(addUserDiv, getPanelFocus(addUserUsername, closeAddUserBtn));
}

const managedPanels = [addRowDiv, addUserDiv, accountDiv, settingsDiv];
const closingPanels = new Set();
let panelReturnFocus = null;

function togglePanel(panel, initialFocus) {
    if (panel.classList.contains('show')) return closePanel(panel);
    panel.classList.add('show');
    panelReturnFocus = document.activeElement;
    panel.setAttribute('aria-hidden', 'false');
    requestAnimationFrame(() => initialFocus.focus());
    showBackdrop();
    animateCSS(panel, `slideIn${panelSide}`);
}

async function closePanel(panel) {
    // A second Escape or click while the panel slides out must not open it again.
    if (closingPanels.has(panel)) return;
    closingPanels.add(panel);
    hideBackdrop();
    await animateCSS(panel, `slideOut${panelSide}`);
    closingPanels.delete(panel);
    panel.classList.remove('show');
    panel.setAttribute('aria-hidden', 'true');
    panelReturnFocus?.focus();
    panelReturnFocus = null;
}

document.addEventListener('keydown', (event) => {
    const activePanel = managedPanels.find((panel) => panel.classList.contains('show'));
    if (!activePanel) return;
    if (event.key === 'Escape') {
        // A dialog opened from the panel closes first
        if (Swal.isVisible() && !Swal.getPopup().classList.contains('swal2-toast')) return;
        event.preventDefault();
        closePanel(activePanel);
        return;
    }
    if (event.key !== 'Tab') return;

    const focusable = [...activePanel.querySelectorAll('button, input, select, textarea, [href], [tabindex]')].filter(
        (element) => !element.disabled && element.tabIndex >= 0 && element.offsetParent !== null
    );
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable.at(-1);
    if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
    }
});

function showBackdrop() {
    panelBackdrop.classList.remove('hidden');
    requestAnimationFrame(() => panelBackdrop.classList.add('show'));
}

function hideBackdrop() {
    panelBackdrop.classList.remove('show');
    panelBackdrop.addEventListener(
        'transitionend',
        () => panelBackdrop.classList.toggle('hidden', !panelBackdrop.classList.contains('show')),
        { once: true }
    );
}

panelBackdrop.addEventListener('click', () => {
    managedPanels.filter((panel) => panel.classList.contains('show')).forEach(closePanel);
});

// Shows a message under a drawer field, or removes it when the message is empty.
function setFieldError(input, message = '') {
    const field = input.closest('.addrow-field');
    const errorId = `${input.id}-error`;
    field.classList.toggle('has-error', !!message);
    document.getElementById(errorId)?.remove();
    if (!message) {
        input.removeAttribute('aria-invalid');
        input.removeAttribute('aria-describedby');
        return;
    }
    const error = document.createElement('span');
    error.id = errorId;
    error.className = 'addrow-field-error';
    error.textContent = message;
    field.querySelector('.addrow-field-content').append(error);
    input.setAttribute('aria-invalid', 'true');
    input.setAttribute('aria-describedby', errorId);
}

function getFieldError(input) {
    if (!input.value.trim()) {
        const field = input.closest('.addrow-field').querySelector('.addrow-field-label').textContent.trim();
        return t('home.fieldRequired', { field });
    }
    return input.validity.typeMismatch ? t('common.enterAValidEmailAddress') : '';
}

// Checks every field and moves the focus to the first one to correct.
function validateFields(inputs, getError = getFieldError) {
    inputs.forEach((input) => setFieldError(input, getError(input)));
    const invalid = inputs.filter((input) => input.hasAttribute('aria-invalid'));
    if (!invalid.length) return true;
    // A message inside a closed section would stay hidden
    invalid.forEach((input) => input.closest('details')?.setAttribute('open', ''));
    invalid[0].focus();
    return false;
}

function resetAddUserForm() {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    addUserUsername.value = '';
    addUserEmail.value = '';
    addUserPassword.value = '';
    addUserRooms.value = '*';
    addUserPlan.value = 'none';
    addUserExpiry.value = '';
    addUserExpiry.min = tomorrow.toISOString().split('T')[0];
    addUserExpiry.required = false;
    addUserExpiryField.classList.add('hidden');
    resetAddUserSvcCards();
    addUserFields.forEach((input) => setFieldError(input));
}

// Reloads the users list, keeping the current page, search and filters.
// keepUnsaved leaves rows with unsaved edits untouched.
function loadUsers({ keepUnsaved = false } = {}) {
    userGetAll()
        .then((users) => {
            console.log('[API] - USER GET ALL RESPONSE', users);
            const userRowIds = new Set((users || []).map((u) => 'user_' + u._id));
            const keptIds = new Set(
                usersDataTable
                    .rows()
                    .nodes()
                    .toArray()
                    .filter((row) => keepUnsaved && userRowIds.has(row.id) && row.querySelector('.has-unsaved-changes'))
                    .map((row) => row.id)
            );
            usersDataTable.rows((index, data, row) => !keptIds.has(row.id)).remove();

            if (users && users.length > 0) {
                const now = new Date();
                const today = now.toISOString().split('T')[0];
                const d7 = new Date(now);
                d7.setDate(d7.getDate() - 7);
                const d30 = new Date(now);
                d30.setDate(d30.getDate() - 30);
                let todayCount = 0,
                    days7Count = 0,
                    days30Count = 0;
                users.forEach((u) => {
                    if (!keptIds.has('user_' + u._id)) {
                        const rowNode = usersDataTable.row.add(getUserRow(u)).node();
                        rowNode.id = 'user_' + u._id;
                    }
                    if (u.createdAt) {
                        const created = new Date(u.createdAt);
                        if (created.toISOString().split('T')[0] === today) todayCount++;
                        if (created >= d7) days7Count++;
                        if (created >= d30) days30Count++;
                    }
                });
                document.getElementById('usersCountAll').textContent = `(${users.length})`;
                document.getElementById('usersCountToday').textContent = `(${todayCount})`;
                document.getElementById('usersCount7Days').textContent = `(${days7Count})`;
                document.getElementById('usersCount30Days').textContent = `(${days30Count})`;
                usersDataTable.draw(false);
                toggleUsersList(true);
            } else {
                document.getElementById('usersCountAll').textContent = '(0)';
                document.getElementById('usersCountToday').textContent = '(0)';
                document.getElementById('usersCount7Days').textContent = '(0)';
                document.getElementById('usersCount30Days').textContent = '(0)';
                usersDataTable.draw();
                toggleUsersList(false);
            }
        })
        .catch((err) => {
            console.error('[API] - USER GET ALL ERROR', err);
            popupMessage('error', t('client.failedToLoadUsersMessage', { message: tServer(err.message) }));
        });
}

function toggleUsersList(hasData) {
    const emptyState = document.getElementById('usersEmptyState');
    const tableWrapper = document.getElementById('usersTable_wrapper');
    elemDisplay(emptyState, !hasData);
    if (tableWrapper) tableWrapper.style.display = hasData ? '' : 'none';
}

function getUserRow(u) {
    const isSelf = u._id === userId;
    const activeChecked = u.active ? 'checked' : '';
    const selfDisabled = isSelf ? 'disabled' : '';
    const userAllow = Array.isArray(u.allow) ? u.allow : ['ALL'];
    const roomsStr = Array.isArray(u.allowedRooms) ? u.allowedRooms.join(', ') : '*';
    const createdDate = u.createdAt ? new Date(u.createdAt).toLocaleDateString(getLocale()) : '-';
    const createdISO = u.createdAt ? new Date(u.createdAt).toISOString().split('T')[0] : '';

    const services = ['ALL', 'P2P', 'SFU', 'C2C', 'BRO', 'CME', 'LK'];

    const roleOptions = [
        { value: 'admin', label: t('client.roleAdmin') },
        { value: 'guest', label: t('client.roleGuest') },
    ];
    const allowDropdownOptions = services.map((s) => ({ value: s, label: s }));
    const selectedAllow = userAllow[0] || 'ALL';
    const planOptions = [
        { value: 'none', label: t('common.none') },
        { value: 'monthly', label: t('common.monthly') },
        { value: 'yearly', label: t('common.annual') },
        { value: 'lifetime', label: t('common.lifetime') },
    ];
    const selectedPlan = ['monthly', 'yearly', 'lifetime'].includes(u.subscriptionType) ? u.subscriptionType : 'none';
    const subscriptionExpires = u.subscriptionExpiresAt
        ? new Date(u.subscriptionExpiresAt).toISOString().split('T')[0]
        : '';
    const plan = getUserPlan(u);
    const planAttributes = `data-user-plan="${selectedPlan}" data-user-plan-active="${plan.className !== 'none'}" data-stripe-managed="${!!u.subscriptionManagedByStripe}"`;
    const planEditor = u.subscriptionManagedByStripe
        ? `<div class="user-plan-editor" ${planAttributes}>
            <span class="user-plan-badge ${plan.className}" data-tippy-content="${t('client.managedByStripe')}">${plan.label}</span>
            <span class="user-plan-managed"><i class="uil uil-lock"></i> ${t('client.stripeManaged')}</span>
        </div>`
        : `<div class="user-plan-editor" ${planAttributes}>
            ${buildCustomDropdownHTML('uplan_' + u._id, planOptions, selectedPlan, false)}
            <input id="uexpires_${u._id}" class="user-plan-expiry" type="date" value="${subscriptionExpires}" aria-label="${t('client.subscriptionExpiry')}" ${['monthly', 'yearly'].includes(selectedPlan) ? '' : 'hidden'} />
        </div>`;

    const userInlineIcons = [
        `<button id="usave_${u._id}" type="button" data-row-action="saveUser" data-row-id="${u._id}" class="action-icon action-save"><i class="uil uil-save" aria-hidden="true"></i><span class="action-label">${t('common.save')}</span></button>`,
    ];
    if (u.stripeSubscriptionDashboardUrl) {
        userInlineIcons.push(
            `<a href="${escapeHtml(u.stripeSubscriptionDashboardUrl)}" target="_blank" rel="noopener noreferrer" class="action-icon" data-tippy-content="${t('client.openSubscriptionInStripe')}" aria-label="${t('client.openUsernameSSubscriptionInStripe', { username: escapeHtml(u.username) })}"><i class="uil uil-external-link-alt" aria-hidden="true"></i></a>`
        );
    }
    if (u.invitationPending && !isSelf) {
        userInlineIcons.push(
            `<button id="uinvite_${u._id}" type="button" data-row-action="resendUserInvitation" data-row-id="${u._id}" class="action-icon invite" data-tippy-content="${t('client.resendInvite')}" aria-label="${t('client.resendInviteToEmail', { email: escapeHtml(u.email) })}"><i class="uil uil-envelope-redo" aria-hidden="true"></i></button>`
        );
    }
    if (u.twoFactorEnabled && !isSelf) {
        userInlineIcons.push(
            `<button type="button" data-row-action="resetUserTwoFactor" data-row-id="${u._id}" class="action-icon" data-tippy-content="${t('client.disableTwoFactorSignIn')}" aria-label="${t('client.disableTwoFactorSignInFor', { email: escapeHtml(u.email) })}"><i class="uil uil-shield-slash" aria-hidden="true"></i></button>`
        );
    }
    if (!isSelf) {
        userInlineIcons.push(
            `<button id="udel_${u._id}" type="button" data-row-action="deleteUser" data-row-id="${u._id}" class="action-icon danger" data-tippy-content="${t('client.deleteUser')}" aria-label="${t('client.deleteUser')}: ${escapeHtml(u.username)}"><i class="uil uil-trash-alt" aria-hidden="true"></i></button>`
        );
    }

    const actionsHtml = `<span class="action-group">${userInlineIcons.join('')}</span>`;

    return [
        `<input id="uname_${u._id}" type="text" value="${escapeHtml(u.username)}" aria-label="${t('client.username')}" readonly />`,
        `<input id="uemail_${u._id}" type="email" value="${escapeHtml(u.email)}" aria-label="${t('common.email')}" readonly />`,
        buildCustomDropdownHTML('urole_' + u._id, roleOptions, u.role, true, isSelf),
        buildCustomDropdownHTML('uallow_' + u._id, allowDropdownOptions, selectedAllow),
        `<input id="urooms_${u._id}" type="text" value="${escapeHtml(roomsStr)}" aria-label="${t('client.allowedRooms')}" />`,
        `<label class="availability-publish user-active-toggle ${isSelf ? 'is-locked' : ''}">
            <input id="uactive_${u._id}" type="checkbox" role="switch" ${activeChecked} ${selfDisabled} />
            <span class="availability-switch" aria-hidden="true"></span>
            <span class="user-active-label">${u.active ? t('client.active') : t('client.inactive')}</span>
        </label>`,
        u.twoFactorEnabled
            ? `<span class="user-2fa-badge on" data-tippy-content="${t('client.twoFactorSignInEnabled')}"><i class="uil uil-shield-check" aria-hidden="true"></i> ${t('common.on')}</span>`
            : `<span class="user-2fa-badge off" data-tippy-content="${t('client.twoFactorSignInNotEnabled')}"><i class="uil uil-shield" aria-hidden="true"></i> ${t('common.off')}</span>`,
        planEditor,
        `<span data-date="${createdISO}" data-tippy-content="${t('client.created')}">${createdDate}</span>`,
        actionsHtml,
    ];
}

function getUserPlan(u) {
    const isActive = u.subscriptionStatus === 'active';
    const notExpired = !u.subscriptionExpiresAt || new Date(u.subscriptionExpiresAt).getTime() > Date.now();

    if (u.subscriptionType === 'lifetime' && isActive) {
        return { label: t('common.lifetime'), className: 'lifetime' };
    }
    if (u.subscriptionType === 'monthly' && isActive && notExpired) {
        return { label: t('common.monthly'), className: 'monthly' };
    }
    if (u.subscriptionType === 'yearly' && isActive && notExpired) {
        return { label: t('common.annual'), className: 'yearly' };
    }
    return { label: t('common.none'), className: 'none' };
}

function updateUserPlanExpiry(id) {
    const plan = document.getElementById(`uplan_${id}`).value;
    const expiry = document.getElementById(`uexpires_${id}`);
    expiry.hidden = !['monthly', 'yearly'].includes(plan);
}

function markUserRowDirty(event) {
    const field = event.target.closest('#usersTableBody input');
    if (!field || field.readOnly || field.disabled) return;
    const row = field.closest('tr');
    if (!row || !row.id) return;
    const id = row.id.replace('user_', '');
    if (field.id === `uplan_${id}`) updateUserPlanExpiry(id);
    if (field.id === `uactive_${id}`) {
        const label = field.closest('.user-active-toggle').querySelector('.user-active-label');
        label.textContent = field.checked ? t('client.active') : t('client.inactive');
    }
    document.getElementById(`usave_${id}`)?.classList.add('has-unsaved-changes');
}

document.getElementById('usersTableBody').addEventListener('input', markUserRowDirty);
document.getElementById('usersTableBody').addEventListener('change', markUserRowDirty);

function escapeHtml(str) {
    if (!str) return '';
    return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function saveUser(id) {
    const role = document.getElementById(`urole_${id}`).value;
    const roomsRaw = document.getElementById(`urooms_${id}`).value.trim();
    const active = document.getElementById(`uactive_${id}`).checked;
    const subscriptionTypeInput = document.getElementById(`uplan_${id}`);

    const allow = [document.getElementById(`uallow_${id}`).value];
    const allowedRooms = roomsRaw
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

    const data = { role, allow, allowedRooms, active };

    if (subscriptionTypeInput) {
        const subscriptionType = subscriptionTypeInput.value;
        const subscriptionExpiry = document.getElementById(`uexpires_${id}`).value;
        const isRecurringPlan = ['monthly', 'yearly'].includes(subscriptionType);
        if (isRecurringPlan && (!subscriptionExpiry || new Date(`${subscriptionExpiry}T23:59:59.999Z`) <= new Date())) {
            popupMessage('warning', t('client.selectAFutureExpiryDateFor'));
            return;
        }

        data.subscriptionType = subscriptionType === 'none' ? null : subscriptionType;
        data.subscriptionStatus = subscriptionType === 'none' ? null : 'active';
        data.subscriptionExpiresAt = isRecurringPlan ? `${subscriptionExpiry}T23:59:59.999Z` : null;
    }

    function doSave() {
        const saveBtn = document.getElementById(`usave_${id}`);
        let saved = false;
        if (saveBtn) btnLoading(saveBtn);

        userUpdate(id, data)
            .then((res) => {
                console.log('[API] - USER UPDATE RESPONSE', res);
                if (res && res.message) {
                    popupMessage('warning', tServer(res.message));
                } else {
                    popupMessage('toast', t('client.userUpdatedSuccessfully'));
                    saved = true;
                    // Drops the mark now: the reload keeps only the other rows with unsaved edits
                    if (saveBtn) btnReset(saveBtn);
                    saveBtn?.classList.remove('has-unsaved-changes');
                    loadUsers({ keepUnsaved: true });
                    loadDashboardStats();
                    setTimeout(() => {
                        flashRow(document.getElementById('user_' + id));
                    }, 300);
                }
            })
            .catch((err) => {
                console.error('[API] - USER UPDATE ERROR', err);
                popupMessage(
                    'error',
                    t('client.failedToUpdateUserMessage', {
                        message: tServer(err.response?.data?.message || err.message),
                    })
                );
            })
            .finally(() => {
                if (saveBtn && !saved) btnReset(saveBtn);
            });
    }

    if (role === 'admin' && id !== userId) {
        Swal.fire({
            allowOutsideClick: false,
            allowEscapeKey: false,
            position: 'top',
            icon: 'warning',
            title: t('client.assignAdminRole'),
            text: t('client.areYouSureYouWantToAssign'),
            showCancelButton: true,
            focusCancel: true,
            reverseButtons: true,
            confirmButtonText: t('client.assignAdminRole'),
            cancelButtonText: t('common.cancel'),
            showClass: { popup: 'animate__animated animate__fadeInDown' },
            hideClass: { popup: 'animate__animated animate__fadeOutUp' },
        }).then((result) => {
            if (result.isConfirmed) doSave();
        });
    } else {
        doSave();
    }
}

function deleteUser(id) {
    if (id === userId) {
        popupMessage('warning', t('client.youCannotDeleteYourOwnAccount'));
        return;
    }
    Swal.fire({
        allowOutsideClick: false,
        allowEscapeKey: false,
        position: 'top',
        icon: 'warning',
        title: t('client.deleteUser'),
        text: t('client.areYouSureYouWantToDelete'),
        showCancelButton: true,
        focusCancel: true,
        customClass: { confirmButton: 'swal-action-danger' },
        reverseButtons: true,
        confirmButtonText: t('client.deleteUser'),
        cancelButtonText: t('client.keepUser'),
        showClass: { popup: 'animate__animated animate__fadeInDown' },
        hideClass: { popup: 'animate__animated animate__fadeOutUp' },
    }).then((result) => {
        if (result.isConfirmed) {
            userDelete(id)
                .then((res) => {
                    console.log('[API] - USER DELETE RESPONSE', res);
                    popupMessage('toast', t('client.userDeletedSuccessfully'));
                    loadUsers({ keepUnsaved: true });
                    loadDashboardStats();
                })
                .catch((err) => {
                    console.error('[API] - USER DELETE ERROR', err);
                    popupMessage('error', t('client.failedToDeleteUserMessage', { message: tServer(err.message) }));
                });
        }
    });
}

function deleteRegularUsers() {
    Swal.fire({
        allowOutsideClick: false,
        allowEscapeKey: false,
        position: 'top',
        icon: 'warning',
        title: t('client.deleteAllRegularUsers'),
        text: t('client.thisPermanentlyDeletesEveryNonAdmin'),
        showCancelButton: true,
        focusCancel: true,
        customClass: { confirmButton: 'swal-action-danger' },
        reverseButtons: true,
        confirmButtonText: t('client.deleteUsers'),
        cancelButtonText: t('common.cancel'),
        showClass: { popup: 'animate__animated animate__fadeInDown' },
        hideClass: { popup: 'animate__animated animate__fadeOutUp' },
    }).then((result) => {
        if (!result.isConfirmed) return;

        deleteUsersBtn.disabled = true;
        userDeleteRegularUsers()
            .then((res) => {
                console.log('[API] - REGULAR USERS DELETE RESPONSE', res);
                popupMessage('toast', tServer(res.message));
                loadUsers();
                loadDashboardStats();
            })
            .catch((err) => {
                console.error('[API] - REGULAR USERS DELETE ERROR', err);
                popupMessage('error', t('client.failedToDeleteUsersMessage', { message: tServer(err.message) }));
            })
            .finally(() => {
                deleteUsersBtn.disabled = false;
            });
    });
}

function getUsersFilterSummary() {
    return {
        search: document.getElementById('usersSearchInput').value.trim() || null,
        created: document.querySelector('.users-filter-chip.active')?.dataset.filter || 'all',
        billing: document.getElementById('usersPlanFilter')?.value || 'all',
    };
}

function exportUsers() {
    const totalCount = usersDataTable.rows().count();
    if (totalCount === 0) {
        popupMessage('info', t('client.thereAreNoUsersToExport'));
        return;
    }
    const filteredIds = usersDataTable
        .rows({ search: 'applied' })
        .nodes()
        .toArray()
        .map((row) => row.id.replace(/^user_/, ''));
    const canExportFiltered = filteredIds.length > 0 && filteredIds.length < totalCount;

    Swal.fire({
        allowOutsideClick: false,
        allowEscapeKey: false,
        position: 'top',
        icon: 'info',
        title: t('client.exportUsersBackup'),
        html: `<div class="users-backup-dialog">
            <p>${t('client.theFileIncludesPasswordHashesAnd')}</p>
            ${canExportFiltered ? `<p>${t('client.aFilteredExportOnlyContainsUsers')}</p>` : ''}
        </div>`,
        showCancelButton: true,
        showDenyButton: canExportFiltered,
        reverseButtons: true,
        confirmButtonText: canExportFiltered
            ? t('client.exportFilteredValue', { value: filteredIds.length })
            : t('client.exportAllValue', { value: totalCount }),
        denyButtonText: t('client.exportAllValue', { value: totalCount }),
        cancelButtonText: t('common.cancel'),
        showClass: { popup: 'animate__animated animate__fadeInDown' },
        hideClass: { popup: 'animate__animated animate__fadeOutUp' },
    }).then((result) => {
        if (result.isConfirmed) downloadUsersBackup(canExportFiltered ? filteredIds : null);
        else if (result.isDenied) downloadUsersBackup(null);
    });
}

function downloadUsersBackup(ids) {
    exportUsersBtn.disabled = true;
    userExport()
        .then((backup) => {
            if (!backup || !Array.isArray(backup.users)) {
                throw new Error(backup?.message || t('client.unexpectedExportResponse'));
            }
            const idSet = ids ? new Set(ids) : null;
            const users = idSet ? backup.users.filter((u) => idSet.has(String(u._id))) : backup.users;
            const scope = idSet ? 'filtered' : 'all';
            const content = JSON.stringify(
                { ...backup, scope, filter: idSet ? getUsersFilterSummary() : null, count: users.length, users },
                null,
                2
            );
            const stamp = String(backup.exportedAt || new Date().toISOString())
                .slice(0, 19)
                .replace(/[:T]/g, '-');
            const url = URL.createObjectURL(new Blob([content], { type: 'application/json;charset=utf-8' }));
            const link = document.createElement('a');
            link.href = url;
            link.download = `mirotalk-users-${scope}-${stamp}.json`;
            link.click();
            URL.revokeObjectURL(url);
            popupMessage('toast', t('client.usersExported', { count: users.length }));
        })
        .catch((err) => {
            console.error('[API] - USERS EXPORT ERROR', err);
            popupMessage(
                'error',
                t('client.failedToExportUsersMessage', {
                    message: escapeHtml(tServer(err.response?.data?.message || err.message)),
                })
            );
        })
        .finally(() => {
            exportUsersBtn.disabled = false;
        });
}

function buildUsersImportCounts(counts) {
    return `<ul class="users-import-counts">
        ${counts.map(([label, value]) => `<li><span>${label}</span><b>${Number(value) || 0}</b></li>`).join('')}
    </ul>`;
}

function buildUsersImportIssues(items, total) {
    const shown = items.slice(0, 10);
    if (shown.length === 0) return '';
    const hidden = total - shown.length;
    return `<ul class="users-import-issues">
        ${shown.map(([label, detail]) => `<li>${escapeHtml(label)}: ${escapeHtml(detail)}</li>`).join('')}
        ${hidden > 0 ? `<li>${t('client.andMore', { count: hidden })}</li>` : ''}
    </ul>`;
}

function buildStripeSyncSummary(report, stripeResults) {
    const linked = report.stripeLinkedCount || 0;
    if (!linked) return '';
    if (!report.stripeSyncAvailable) {
        return `<p>${t('client.stripeLinkedDisabled', { count: linked })}</p>`;
    }
    if (report.dryRun) {
        return `<p>${t('client.stripeLinkedResync', { count: linked })}</p>`;
    }
    if (!stripeResults) return '';

    const countOf = (status) => stripeResults.filter((item) => item.status === status).length;
    const details = stripeResults
        .filter((item) => item.status === 'updated' || item.status === 'error')
        .map((item) => [
            item.email || item.id,
            item.status === 'error'
                ? t('client.failedWithReason', { message: tServer(item.message) })
                : item.changes.map(tServer).join('; '),
        ]);
    return `<p class="users-import-section">${t('client.stripeReSync')}</p>
        ${buildUsersImportCounts([
            [t('client.updatedFromStripe'), countOf('updated')],
            [t('client.alreadyUpToDate'), countOf('unchanged') + countOf('skipped')],
            [t('client.failed'), countOf('error')],
        ])}
        ${buildUsersImportIssues(details, details.length)}`;
}

function buildUsersImportSummary(report, stripeResults) {
    const counts = [
        [t('client.usersInFile'), report.total],
        [
            report.dryRun ? t('client.willBeCreated') : t('client.created'),
            report.dryRun ? report.toCreate : report.created,
        ],
        [t('client.skipped'), report.skippedCount],
        [t('client.invalid'), report.invalidCount],
    ];
    if (!report.dryRun && report.failed) counts.push([t('client.failed'), report.failed]);

    const issues = [...(report.skipped || []), ...(report.invalid || [])].map((item) => [
        item.email || t('client.recordNumber', { number: item.index + 1 }),
        tServer(item.reason),
    ]);

    return `<div class="users-backup-dialog">
        ${buildUsersImportCounts(counts)}
        ${buildUsersImportIssues(issues, report.skippedCount + report.invalidCount)}
        <p>${t('client.existingUsersAreNeverModified')}</p>
        ${buildStripeSyncSummary(report, stripeResults)}
    </div>`;
}

async function syncImportedUsersWithStripe(ids) {
    const batchSize = 20;
    const results = [];
    Swal.fire({
        allowOutsideClick: false,
        allowEscapeKey: false,
        position: 'top',
        title: t('client.syncingBillingWithStripe'),
        html: `<div class="users-backup-dialog"><p id="users-stripe-sync-progress">${t('client.usersProgress', { done: 0, count: ids.length })}</p></div>`,
        showConfirmButton: false,
        didOpen: () => Swal.showLoading(),
    });
    for (let i = 0; i < ids.length; i += batchSize) {
        const batch = ids.slice(i, i + batchSize);
        try {
            const response = await stripeSyncUsers(batch);
            if (!Array.isArray(response?.results))
                throw new Error(response?.message || t('client.unexpectedSyncResponse'));
            results.push(...response.results);
        } catch (err) {
            const message = tServer(err.response?.data?.message || err.message);
            results.push(...batch.map((id) => ({ id, email: null, status: 'error', changes: [], message })));
        }
        const progress = document.getElementById('users-stripe-sync-progress');
        if (progress)
            progress.textContent = t('client.usersProgress', {
                done: Math.min(i + batchSize, ids.length),
                count: ids.length,
            });
    }
    console.log('[API] - USERS STRIPE SYNC RESPONSE', results);
    return results;
}

function isUsersImportReport(report) {
    return report && typeof report.total === 'number' && typeof report.toCreate === 'number';
}

async function importUsersBackup(file) {
    if (file.size > USERS_BACKUP_MAX_BYTES) {
        popupMessage('warning', t('client.theBackupFileIsLargerThan'));
        return;
    }
    let backup;
    try {
        backup = JSON.parse(await file.text());
    } catch (err) {
        popupMessage('error', t('client.theSelectedFileIsNotA'));
        return;
    }

    importUsersBtn.disabled = true;
    try {
        const preview = await userImport(backup, true);
        if (!isUsersImportReport(preview)) throw new Error(preview?.message || t('client.unexpectedImportResponse'));

        if (preview.toCreate === 0) {
            Swal.fire({
                position: 'top',
                icon: 'info',
                title: t('client.nothingToImport'),
                html: buildUsersImportSummary(preview),
                showClass: { popup: 'animate__animated animate__fadeInDown' },
                hideClass: { popup: 'animate__animated animate__fadeOutUp' },
            });
            return;
        }

        const result = await Swal.fire({
            allowOutsideClick: false,
            allowEscapeKey: false,
            position: 'top',
            icon: 'question',
            title: t('client.importUsers'),
            html: buildUsersImportSummary(preview),
            showCancelButton: true,
            reverseButtons: true,
            confirmButtonText: t('client.importUsersButton', { count: preview.toCreate }),
            cancelButtonText: t('common.cancel'),
            showClass: { popup: 'animate__animated animate__fadeInDown' },
            hideClass: { popup: 'animate__animated animate__fadeOutUp' },
        });
        if (!result.isConfirmed) return;

        const report = await userImport(backup, false);
        if (!isUsersImportReport(report)) throw new Error(report?.message || t('client.unexpectedImportResponse'));
        console.log('[API] - USERS IMPORT RESPONSE', report);
        const stripeResults =
            report.stripeSyncAvailable && report.stripeSyncIds?.length
                ? await syncImportedUsersWithStripe(report.stripeSyncIds)
                : null;
        loadUsers();
        loadDashboardStats();
        const hasProblems = report.failed || stripeResults?.some((item) => item.status === 'error');
        Swal.fire({
            position: 'top',
            icon: hasProblems ? 'warning' : 'success',
            title: t('client.importFinished'),
            html: buildUsersImportSummary(report, stripeResults),
            showClass: { popup: 'animate__animated animate__fadeInDown' },
            hideClass: { popup: 'animate__animated animate__fadeOutUp' },
        });
    } catch (err) {
        console.error('[API] - USERS IMPORT ERROR', err);
        popupMessage(
            'error',
            t('client.failedToImportUsersMessage', {
                message: escapeHtml(tServer(err.response?.data?.message || err.message)),
            })
        );
    } finally {
        importUsersBtn.disabled = false;
    }
}

function createUser() {
    const username = addUserUsername.value.trim();
    const email = addUserEmail.value.trim().toLowerCase();
    const password = addUserPassword.value;
    const roomsRaw = addUserRooms.value.trim();
    const subscriptionType = addUserPlan.value;
    const subscriptionExpiry = addUserExpiry.value;

    const isRecurringPlan = ['monthly', 'yearly'].includes(subscriptionType);
    const isExpiryInvalid =
        isRecurringPlan && (!subscriptionExpiry || new Date(`${subscriptionExpiry}T23:59:59.999Z`) <= new Date());
    const getError = (input) => {
        if (input !== addUserExpiry) return getFieldError(input);
        return isExpiryInvalid ? t('client.selectAFutureExpiryDateFor') : '';
    };
    if (!validateFields(addUserFields, getError)) return;

    const allow = getSelectedSvcValues();
    if (allow.length === 0) allow.push('ALL');

    const allowedRooms = roomsRaw
        ? roomsRaw
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean)
        : ['*'];

    const data = {
        username,
        email,
        password,
        allow,
        allowedRooms,
        subscriptionType: subscriptionType === 'none' ? null : subscriptionType,
        subscriptionExpiresAt: isRecurringPlan ? `${subscriptionExpiry}T23:59:59.999Z` : null,
    };

    btnLoading(addUserBtn, t('client.creating'));

    userAdminCreate(data)
        .then((res) => {
            console.log('[API] - USER CREATE RESPONSE', res);
            if (res && res.message && !res._id) {
                popupMessage('info', tServer(res.message));
            } else if (res && res._id) {
                toggleAddUserPanel();
                loadUsers({ keepUnsaved: true });
                loadDashboardStats();
                promptSendInvitation(username, email);
            }
        })
        .catch((err) => {
            console.error('[API] - USER CREATE ERROR', err);
            const msg = tServer(err.response?.data?.message || err.message);
            popupMessage('error', t('client.failedToCreateUserMessage', { message: msg }));
        })
        .finally(() => {
            btnReset(addUserBtn);
        });
}

function promptSendInvitation(username, email) {
    Swal.fire({
        allowOutsideClick: false,
        allowEscapeKey: true,
        position: 'top',
        icon: 'success',
        title: t('client.userCreated'),
        html: t('client.sendEmailASecureLinkTo', { email: escapeHtml(email) }),
        showCancelButton: true,
        reverseButtons: true,
        confirmButtonText: `<i class="uil uil-envelope-send"></i> ${t('client.sendInvitation')}`,
        cancelButtonText: t('client.skip'),
        showClass: { popup: 'animate__animated animate__fadeInDown' },
        hideClass: { popup: 'animate__animated animate__fadeOutUp' },
    }).then((result) => {
        if (result.isConfirmed) {
            userSendInvitation({ username, email })
                .then((res) => {
                    console.log('[API] - SEND INVITATION RESPONSE', res);
                    popupMessage('toast', t('client.invitationEmailSentSuccessfully'));
                })
                .catch((err) => {
                    console.error('[API] - SEND INVITATION ERROR', err);
                    const msg = tServer(err.response?.data?.message || err.message);
                    popupMessage('error', t('client.failedToSendInvitationMessage', { message: msg }));
                });
        } else {
            popupMessage('toast', t('client.userCreatedSuccessfully'));
        }
    });
}

function resendUserInvitation(id) {
    const username = document.getElementById(`uname_${id}`)?.value;
    const email = document.getElementById(`uemail_${id}`)?.value;
    if (!username || !email) return popupMessage('error', t('client.unableToIdentifyThisUser'));

    Swal.fire({
        position: 'top',
        icon: 'question',
        title: t('client.resendAccountInvitation'),
        html: t('client.sendEmailANewPasswordSetup', { email: escapeHtml(email) }),
        showCancelButton: true,
        reverseButtons: true,
        confirmButtonText: `<i class="uil uil-envelope-redo"></i> ${t('client.resendInvite')}`,
        cancelButtonText: t('common.cancel'),
    }).then((result) => {
        if (!result.isConfirmed) return;
        const inviteButton = document.getElementById(`uinvite_${id}`);
        if (inviteButton) btnLoading(inviteButton);
        userSendInvitation({ username, email })
            .then(() => {
                popupMessage('toast', t('client.aNewAccountSetupLinkWas'));
                if (inviteButton) btnReset(inviteButton);
                loadUsers({ keepUnsaved: true });
            })
            .catch((err) => {
                console.error('[API] - RESEND INVITATION ERROR', err);
                const message = tServer(err.response?.data?.message || err.message);
                popupMessage('error', t('client.failedToResendInvitationMessage', { message }));
                if (inviteButton) btnReset(inviteButton);
            });
    });
}

function resetUserTwoFactor(id) {
    if (id === userId) {
        popupMessage('warning', t('client.useAccountTwoFactorSignIn'));
        return;
    }
    const email = document.getElementById(`uemail_${id}`)?.value || t('client.thisUser');

    Swal.fire({
        allowOutsideClick: false,
        allowEscapeKey: false,
        position: 'top',
        icon: 'warning',
        title: t('client.disableTwoFactorSignIn2'),
        html: t('client.emailWillBeAbleToSign', { email: escapeHtml(email) }),
        showCancelButton: true,
        focusCancel: true,
        customClass: { confirmButton: 'swal-action-danger' },
        reverseButtons: true,
        confirmButtonText: `<i class="uil uil-shield-slash"></i> ${t('client.disable2fa')}`,
        cancelButtonText: t('common.cancel'),
        showClass: { popup: 'animate__animated animate__fadeInDown' },
        hideClass: { popup: 'animate__animated animate__fadeOutUp' },
    }).then((result) => {
        if (!result.isConfirmed) return;
        twoFactorAdminReset(id)
            .then(() => {
                popupMessage('toast', t('client.twoFactorSignInDisabled'));
                loadUsers({ keepUnsaved: true });
            })
            .catch((err) => {
                console.error('[API] - TWO-FACTOR RESET ERROR', err);
                const message = tServer(err.response?.data?.message || err.message);
                popupMessage('error', t('client.failedToDisableTwoFactorSign', { message }));
            });
    });
}

let roomsRequested = false;
let latestRoomsRequest = 0;

// Reloads the rooms list, keeping the current page, search and filter.
// keepUnsaved leaves rows with unsaved edits untouched. Resolves to null when a newer reload took over.
async function loadRooms({ keepUnsaved = false } = {}) {
    roomsRequested = true;
    const request = ++latestRoomsRequest;
    const rooms = (await roomFindBy(userId)) || [];
    if (request !== latestRoomsRequest) return null;
    console.log('[API] - GET ALL ROOMS RESPONSE', rooms);

    const roomIds = new Set(rooms.map((room) => room._id));
    const isKept = (row) => keepUnsaved && roomIds.has(row.id) && !!row.querySelector('.has-unsaved-changes');
    const keptIds = new Set(
        dataTable
            .rows()
            .nodes()
            .toArray()
            .filter(isKept)
            .map((row) => row.id)
    );
    dataTable.rows((index, data, row) => !keptIds.has(row.id)).remove();

    const today = new Date().toISOString().split('T')[0];
    rooms.forEach((obj) => {
        if (keptIds.has(obj._id)) return;
        const tableRow = getRow(obj);
        if (!tableRow) return;
        const rowNode = dataTable.row.add(tableRow).node();
        rowNode.id = obj._id;
        if (obj.date < today) rowNode.classList.add('room-past');
        else if (obj.date === today) rowNode.classList.add('room-today');
    });
    toggleRoomsList(rooms.length > 0);
    dataTable.draw(false);
    return rooms;
}

function showRoomsLoadError(err) {
    console.error('[API] - GET ALL ROOMS ERROR', err);
    popupMessage('error', t('client.apiGetAllRoomsErrorMessage', { message: tServer(err.message) }));
}

async function showDataTable() {
    loadRooms()
        .then((res) => {
            if (res && res.length > 0) {
                const today = new Date().toISOString().split('T')[0];
                const pastRooms = res.filter((obj) => obj.date < today);
                if (pastRooms.length > 0) {
                    Swal.fire({
                        allowOutsideClick: false,
                        allowEscapeKey: false,
                        position: 'top',
                        icon: 'warning',
                        title: t('client.expiredRoomsFound'),
                        text: `${t('client.expiredRoomsFoundText', { count: pastRooms.length })}${linkedDeleteWarning(pastRooms.map((room) => room._id))}`,
                        showCancelButton: true,
                        focusCancel: true,
                        customClass: { confirmButton: 'swal-action-danger' },
                        reverseButtons: true,
                        confirmButtonText: t('client.deleteExpiredRooms'),
                        cancelButtonText: t('client.keepRooms'),
                        showClass: { popup: 'animate__animated animate__fadeInDown' },
                        hideClass: { popup: 'animate__animated animate__fadeOutUp' },
                    }).then((result) => {
                        if (result.isConfirmed) {
                            const pastIds = pastRooms.map((r) => r._id);
                            Promise.all(pastIds.map((id) => roomDelete(id)))
                                .then(() => {
                                    console.log('[API] - DELETE PAST ROOMS RESPONSE', pastIds);
                                    pastIds.forEach((id) => dataTable.row(`#${id}`).remove());
                                    dataTable.draw();
                                    toggleRoomsList(dataTable.rows().count() > 0);
                                    debouncedLoadStats();
                                    popupMessage('toast', t('client.expiredRoomsDeleted', { count: pastIds.length }));
                                })
                                .catch((err) => {
                                    console.log('[API] - DELETE PAST ROOMS ERROR', err);
                                    popupMessage(
                                        'error',
                                        t('client.failedToDeleteExpiredRoomsMessage', { message: tServer(err.message) })
                                    );
                                });
                        }
                    });
                }
            }
        })
        .catch(showRoomsLoadError);
}

function addRow() {
    const data = getFormValues();

    // Users limited to some rooms choose one from a list instead of typing its name
    const inputs = user.allowedRoomsALL ? addRowFields : addRowFields.filter((input) => input !== addRoom);
    if (!validateFields(inputs)) return;

    btnLoading(addRowBtn, t('client.creating'));

    roomCreate(data)
        .then((res) => {
            console.log('[API] - ROOM CREATE RESPONSE', res);
            if (res.message) {
                popupMessage('warning', tServer(res.message));
            } else {
                const tableRow = getRow(res);
                if (tableRow) {
                    dataTable.row.add(tableRow).node().id = res._id;
                    dataTable.draw();
                    addRowToolTips(res._id);
                    initVisibleRowsFlatpickr();
                    toggleAddRows();
                    toggleRoomsList(true);
                    debouncedLoadStats();
                }
            }
        })
        .catch((err) => {
            console.error('[API] - ROOM CREATE ERROR', err);
            popupMessage(
                'error',
                t('client.apiRoomCreateErrorMessage', { message: tServer(err.response?.data?.message || err.message) })
            );
        })
        .finally(() => {
            btnReset(addRowBtn);
        });
}

function recurringBadgeTooltip(obj, recurring) {
    try {
        if (!obj || !obj.date || !obj.time) return t('client.recurringWeeklyInvitationActive');
        const day = new Date(`${obj.date}T00:00:00Z`).toLocaleDateString(getLocale(), {
            weekday: 'short',
            timeZone: 'UTC',
        });
        const zone = obj.timezone || 'UTC';
        const recipients = recurring && Array.isArray(recurring.recipients) ? recurring.recipients.length : 0;
        const recLabel = recipients ? ` • ${t('client.recipientCount', { count: recipients })}` : '';
        const durLabel = obj && obj.duration ? ` • ${formatDurationLabel(obj.duration)}` : '';
        return `${t('client.recurringWeekly')} • ${day} ${obj.time} (${zone})${durLabel}${recLabel}`;
    } catch (_) {
        return t('client.recurringWeeklyInvitationActive');
    }
}

// Rich HTML tooltip for the recurring badge — clones #recurringTooltipTemplate from client.html
// and fills the data-slot placeholders. Returns the populated outerHTML for tippy (allowHTML).
function recurringBadgeTooltipHTML(obj, recurring) {
    let nextLabel = '—';
    try {
        if (obj && obj.date && obj.time) {
            const day = new Date(`${obj.date}T00:00:00Z`).toLocaleDateString(getLocale(), {
                weekday: 'short',
                timeZone: 'UTC',
            });
            nextLabel = `${day} • ${obj.time} • ${obj.timezone || 'UTC'}`;
        }
    } catch (_) {}

    const recipients = recurring && Array.isArray(recurring.recipients) ? recurring.recipients.length : 0;
    const recipientsLine = recipients ? t('client.recipientCount', { count: recipients }) : t('client.noRecipients');

    let lastLine = '';
    if (recurring && recurring.lastRunAt) {
        try {
            const last = new Date(recurring.lastRunAt);
            if (!isNaN(last.getTime())) {
                lastLine = t('client.lastSent', {
                    date: `${last.toLocaleDateString(getLocale(), { month: 'short', day: 'numeric' })} ${last.toLocaleTimeString(getLocale(), { hour: '2-digit', minute: '2-digit' })}`,
                });
            }
        } catch (_) {}
    }

    const tpl = document.getElementById('recurringTooltipTemplate');
    if (!tpl || !tpl.content) {
        // Fallback (template missing) — minimal plain text so tippy still renders something.
        return `${t('client.recurringWeekly')} • ${t('client.nextOccurrence', { date: nextLabel })} • ${recipientsLine}`;
    }

    const frag = tpl.content.cloneNode(true);
    const root = frag.querySelector('.tippy-recurring');
    const setSlot = (name, text) => {
        const el = root.querySelector(`[data-slot="${name}"]`);
        if (el) el.textContent = text;
        return el;
    };

    setSlot('next', nextLabel);
    const cdEl = setSlot('countdown', '');
    if (cdEl) cdEl.hidden = true;

    setSlot('recipients', recipientsLine);

    const durationRow = root.querySelector('[data-slot="duration-row"]');
    if (obj && obj.duration) {
        setSlot('duration', formatDurationLabel(obj.duration));
        if (durationRow) durationRow.hidden = false;
    } else if (durationRow) {
        durationRow.hidden = true;
    }

    const lastRow = root.querySelector('[data-slot="last-row"]');
    if (lastLine) {
        setSlot('last', lastLine);
        if (lastRow) lastRow.hidden = false;
    } else if (lastRow) {
        lastRow.hidden = true;
    }

    return root.outerHTML;
}

function getRow(obj) {
    if (
        !config.MiroTalk.P2P.Visible &&
        !config.MiroTalk.SFU.Visible &&
        !config.MiroTalk.C2C.Visible &&
        !config.MiroTalk.BRO.Visible
    )
        return;

    const today = new Date().toISOString().split('T')[0];
    const isPast = obj.date < today;

    // Cache recurring state so other UI flows (delete, modal) can read it without an extra API call.
    const recurring = obj.recurring && obj.recurring.enabled ? obj.recurring : null;
    window.__roomRecurring = window.__roomRecurring || {};
    window.__roomRecurring[obj._id] = recurring;
    const reminder =
        obj.reminder && (obj.reminder.enabled || (obj.reminder.status && obj.reminder.status !== 'canceled'))
            ? obj.reminder
            : null;
    window.__roomReminder = window.__roomReminder || {};
    window.__roomReminder[obj._id] = reminder;
    window.__roomSchedule = window.__roomSchedule || {};
    window.__roomSchedule[obj._id] = {
        date: obj.date,
        time: obj.time,
        timezone: obj.timezone || 'UTC',
        startAt: obj.startAt,
    };
    // A guest booking or an event owns the schedule of its room, so it is read-only here.
    const { booking = null, event = null } = obj;
    window.__roomLinks = window.__roomLinks || {};
    window.__roomLinks[obj._id] = { booking, event };
    const scheduleLocked = isPast || !!booking || !!event;
    const eventLocked = isPast || !!event;
    let linkBadge = '';
    if (booking) {
        linkBadge = `<button type="button" class="recurring-badge room-link-badge" data-row-action="openRoomLink" data-row-id="${obj._id}" data-tippy-content="${escapeHtml(t('client.bookedByGuestNameClickTo', { guestName: booking.guestName }))}"><i class="uil uil-calendar-alt"></i>${t('client.booked')}</button>`;
    } else if (event) {
        linkBadge = `<button type="button" class="recurring-badge room-link-badge" data-row-action="openRoomLink" data-row-id="${obj._id}" data-tippy-content="${event.published ? t('client.publicEventClickToView') : t('client.draftEventClickToView')}"><i class="uil uil-ticket"></i>${t('client.event')}</button>`;
    }
    const automationBadges = [];
    if (recurring) {
        automationBadges.push(
            `<button id="${obj._id}_recurring" type="button" class="recurring-badge" data-row-action="disableRecurringInvitation" data-row-id="${obj._id}" data-tippy="${escapeHtml(t('client.clickToDisable', { details: recurringBadgeTooltip(obj, recurring) }))}" data-tippy-html="${encodeURIComponent(recurringBadgeTooltipHTML(obj, recurring))}"><i class="uil uil-sync"></i>${t('client.recurring')}</button>`
        );
    }
    if (reminder) {
        const status = reminder.status || (reminder.enabled ? 'scheduled' : 'sent');
        const reminderAt = reminder.scheduledFor ? new Date(reminder.scheduledFor).toLocaleString(getLocale()) : '';
        const attempts = Number(reminder.attempts) || 0;
        const tooltip =
            status === 'scheduled'
                ? t('client.reminderScheduledForReminderAtClick', { reminderAt })
                : status === 'sent'
                  ? reminder.sentAt
                      ? t('client.reminderSentAt', { date: new Date(reminder.sentAt).toLocaleString(getLocale()) })
                      : t('client.reminderSent')
                  : status === 'retrying'
                    ? t('client.reminderRetrying', { count: attempts })
                    : status === 'failed'
                      ? reminder.lastError
                          ? t('client.reminderFailedWithReason', { message: tServer(reminder.lastError) })
                          : t('client.reminderFailed')
                      : t('client.reminderQueuedForDelivery');
        if (status === 'scheduled') {
            automationBadges.push(
                `<button id="${obj._id}_reminder" type="button" class="recurring-badge reminder-badge" data-row-action="disableRoomReminder" data-row-id="${obj._id}" data-tippy-content="${escapeHtml(tooltip)}"><i class="uil uil-bell"></i>${t('client.reminder')}</button>`
            );
        } else if (status !== 'canceled') {
            const icon =
                status === 'sent' ? 'uil-check' : status === 'failed' ? 'uil-exclamation-triangle' : 'uil-clock';
            automationBadges.push(
                `<span id="${obj._id}_reminder" class="recurring-badge reminder-badge-${status}" data-tippy-content="${escapeHtml(tooltip)}"><i class="uil ${icon}"></i>${escapeHtml(statusLabel(status))}</span>`
            );
        }
    }
    const automationCell = automationBadges.length
        ? automationBadges.join('')
        : `<span class="recurring-badge recurring-badge-off" data-tippy-content="${t('client.noInvitationAutomationEnabled')}"><i class="uil uil-bell-slash"></i>${t('common.off')}</span>`;

    // Inline primary actions (1-click)
    const inlineIcons = [];
    if (config.BUTTONS.joinInternal && !isPast) {
        inlineIcons.push(
            `<button id="${obj._id}_joinInternal" type="button" data-row-action="joinRoom" data-row-id="${obj._id}" class="action-icon action-primary"><i class="uil uil-play"></i><span class="action-label">${t('common.join')}</span></button>`
        );
    }
    if (config.BUTTONS.updateRow && !isPast) {
        inlineIcons.push(
            `<button id="${obj._id}_save" type="button" data-row-action="updateRow" data-row-id="${obj._id}" class="action-icon" data-tippy="${t('common.save')}" aria-label="${t('client.saveRoom')}"><i class="uil uil-save"></i></button>`
        );
    }
    if (config.BUTTONS.delRow) {
        inlineIcons.push(
            `<button id="${obj._id}_delete" type="button" data-row-action="delRow" data-row-id="${obj._id}" class="action-icon danger" data-tippy="${t('common.delete')}" aria-label="${t('client.deleteRoom')}"><i class="uil uil-trash-alt"></i></button>`
        );
    }

    // Dropdown secondary actions (skip entirely for past rooms)
    const actionItems = [];

    if (!isPast) {
        if (config.BUTTONS.copyRoom) {
            actionItems.push(
                `<button id="${obj._id}_copy" class="action-dropdown-item" data-row-action="copyRoom" data-row-id="${obj._id}"><i class="uil uil-copy"></i> ${t('common.copyRoom')}</button>`
            );
        }
        if (config.BUTTONS.shareRoom && isMobile) {
            actionItems.push(
                `<button id="${obj._id}_share" class="action-dropdown-item" data-row-action="shareRoom" data-row-id="${obj._id}"><i class="uil uil-share-alt"></i> ${t('client.shareRoom')}</button>`
            );
        }
        if (config.BUTTONS.setRandomRoom && user.allowedRoomsALL) {
            actionItems.push(
                `<button id="${obj._id}_randomRoom" class="action-dropdown-item" data-row-action="setRandomRoom" data-row-id="${obj._id}"><i class="uil uil-redo"></i> ${t('client.randomRoom')}</button>`
            );
        }

        if (actionItems.length > 0 && (config.BUTTONS.sendEmail || config.BUTTONS.sendSmSInvitation)) {
            actionItems.push(`<div class="action-dropdown-divider"></div>`);
        }

        if (config.BUTTONS.sendEmail) {
            actionItems.push(
                `<button id="${obj._id}_send_email" class="action-dropdown-item" data-row-action="sendEmail" data-row-id="${obj._id}"><i class="uil uil-envelope-open"></i> ${t('client.sendEmail')}</button>`
            );
            if (config.EMAIL_INVITATION && config.EMAIL_INVITATION.serverSide) {
                actionItems.push(
                    `<button id="${obj._id}_send_email_server" class="action-dropdown-item" data-row-action="openServerInvitationModal" data-row-id="${obj._id}"><i class="uil uil-envelope-send"></i> ${t('client.sendInvitation')}</button>`
                );
            }
            if (config.EMAIL_INVITATION && config.EMAIL_INVITATION.recurring && recurring) {
                actionItems.push(
                    `<button id="${obj._id}_recurring_off" class="action-dropdown-item" data-row-action="disableRecurringInvitation" data-row-id="${obj._id}"><i class="uil uil-sync-slash"></i> ${t('client.disableRecurring')}</button>`
                );
            }
        }
        if (config.BUTTONS.sendSmSInvitation) {
            actionItems.push(
                `<button id="${obj._id}_send_sms" class="action-dropdown-item" data-row-action="sendSmSInvitation" data-row-id="${obj._id}"><i class="uil uil-comment-alt-message"></i> ${t('client.sendSms')}</button>`
            );
        }

        actionItems.push(`<div class="action-dropdown-divider"></div>`);
        actionItems.push(
            `<button class="action-dropdown-item" data-row-action="addRoomToGoogleCalendar" data-row-id="${obj._id}"><i class="uil uil-google"></i> ${t('common.googleCalendar')}</button>`,
            `<button class="action-dropdown-item" data-row-action="addRoomToOutlook" data-row-id="${obj._id}"><i class="uil uil-microsoft"></i> ${t('common.outlookCalendar')}</button>`,
            `<button class="action-dropdown-item" data-row-action="downloadRoomIcs" data-row-id="${obj._id}"><i class="uil uil-calendar-alt"></i> ${t('client.downloadIcs')}</button>`
        );

        if (config.BUTTONS.joinExternal) {
            if (actionItems.length > 0) actionItems.push(`<div class="action-dropdown-divider"></div>`);
        }

        if (config.BUTTONS.joinExternal) {
            actionItems.push(
                `<button id="${obj._id}_joinExternal" class="action-dropdown-item" data-row-action="joinRoomExternal" data-row-id="${obj._id}"><i class="uil uil-external-link-alt"></i> ${t('client.joinViaLink')}</button>`
            );
        }
    }

    if (config.EMAIL_INVITATION && config.EMAIL_INVITATION.serverSide) {
        if (actionItems.length > 0) actionItems.push(`<div class="action-dropdown-divider"></div>`);
        actionItems.push(
            `<button class="action-dropdown-item" data-row-action="openInvitationHistory" data-row-id="${obj._id}"><i class="uil uil-users-alt"></i> ${t('client.attendeesHistory')}</button>`
        );
    }

    let rooms = `<input id="${obj._id}_room" type="text" aria-label="${t('client.roomName')}" placeholder="${t('client.roomName')}" name="room" value="${escapeHtml(obj.room)}"${isPast ? ' readonly' : ''}/>`;

    if (!user.allowedRoomsALL) {
        const roomOptions = user.allowedRooms.map((room) => ({ value: room, label: room }));
        rooms = buildCustomDropdownHTML(obj._id + '_room', roomOptions, obj.room, false, isPast);
    }

    const typeOptions = [
        config.MiroTalk.P2P.Visible && { value: 'P2P', label: 'P2P' },
        config.MiroTalk.SFU.Visible && { value: 'SFU', label: 'SFU' },
        config.MiroTalk.C2C.Visible && { value: 'C2C', label: 'C2C' },
        config.MiroTalk.BRO.Visible && { value: 'BRO', label: 'BRO' },
        config.MiroTalk.CME?.Visible && { value: 'CME', label: 'CME' },
        config.MiroTalk.LK?.Visible && { value: 'LK', label: 'LK' },
    ].filter(Boolean);

    const ro = isPast ? ' readonly' : '';
    const scheduleRo = scheduleLocked ? ' readonly' : '';
    // On phones the pickers replace the on-screen keyboard, which would cover them.
    const pickerInput = isMobile ? ' inputmode="none"' : '';
    const durationCellHtml = buildDurationSelectHTML(
        `${obj._id}_duration`,
        obj.duration != null && obj.duration !== '' ? Number(obj.duration) : DEFAULT_DURATION_MIN,
        scheduleLocked
    );
    const roomTypeIntent = escapeHtml(ROOM_TYPE_LABELS[obj.type] || obj.type);
    const roomTypeControl = `<div class="room-type-control" data-tippy-content="${escapeHtml(obj.type)} - ${roomTypeIntent}">
        <span class="room-type-intent">${roomTypeIntent}</span>
        ${buildCustomDropdownHTML(obj._id + '_type', typeOptions, obj.type, false, eventLocked)}
    </div>`;

    return [
        roomTypeControl,
        `<input id="${obj._id}_tag" type="text" name="tag" aria-label="${t('client.meetingTitle')}" placeholder="${t('client.meetingTitle')}" value="${escapeHtml(obj.tag)}"${eventLocked ? ' readonly' : ''}/>${linkBadge}`,
        `<input id="${obj._id}_email" type="email" name="email" aria-label="${t('common.emailAddress')}" placeholder="${t('common.emailAddress')}" value="${escapeHtml(obj.email)}"${ro}/>`,
        `<input id="${obj._id}_phone" type="text" inputmode="tel" name="text" aria-label="${t('client.phoneNumber')}" placeholder="${t('client.phoneNumber')}" value="${escapeHtml(obj.phone)}"${ro}/>`,
        `<input id="${obj._id}_date" type="text" name="date" aria-label="${t('client.meetingDate')}" placeholder="${t('client.date')}" value="${escapeHtml(obj.date)}" class="flatpickr-date"${pickerInput}${scheduleRo}/>`,
        `<input id="${obj._id}_time" type="text" name="time" aria-label="${t('client.meetingTime')}" placeholder="${t('client.time')}" value="${escapeHtml(obj.time)}" class="flatpickr-time"${pickerInput}${scheduleRo}/>`,
        durationCellHtml,
        rooms,
        automationCell,
        `<div class="action-cell">
            <span class="action-group">${inlineIcons.join('')}</span>
            ${
                actionItems.length > 0
                    ? `
            <div class="action-dropdown-wrap">
                <button type="button" class="action-dropdown-trigger" aria-label="${t('client.moreRoomActions')}" aria-expanded="false">
                    <i class="uil uil-ellipsis-v"></i>
                </button>
                <div class="action-dropdown-menu">
                    ${actionItems.join('\n                    ')}
                </div>
            </div>`
                    : ''
            }
        </div>`,
    ];
}

function toggleRoomDetails(row, open = !row.classList.contains('room-details-open')) {
    row.classList.toggle('room-details-open', open);
    row.querySelector('.room-details-toggle').setAttribute('aria-expanded', String(open));
}

function addRowToolTips(id) {
    // Attach tippy tooltip to the recurring badge / placeholder if present.
    const el = document.getElementById(`${id}_recurring`);
    if (el && !el._tippy) {
        if (el.dataset.tippyHtml) {
            // Rich HTML tooltip for the active recurring badge.
            let html = '';
            try {
                html = decodeURIComponent(el.dataset.tippyHtml);
            } catch (_) {
                html = el.dataset.tippy || '';
            }
            setTippy(el, html, 'top', {
                allowHTML: true,
                theme: 'recurring',
                maxWidth: 280,
                offset: [0, 10],
                animation: 'shift-away',
                interactive: false,
            });
        } else if (el.dataset.tippy) {
            setTippy(el, el.dataset.tippy, 'top');
        }
    }
    // Join / Save / Delete inline action icons — use tippy for consistency with the badge.
    const saveEl = document.getElementById(`${id}_save`);
    if (saveEl && !saveEl._tippy) {
        setTippy(saveEl, t('common.save'), 'top');
        saveEl.removeAttribute('title');
    }
    const delEl = document.getElementById(`${id}_delete`);
    if (delEl && !delEl._tippy) {
        setTippy(delEl, t('common.delete'), 'top');
        delEl.removeAttribute('title');
    }
}

// Safari keeps `position: fixed` menus inside the sticky actions cell clipped by the table's
// horizontal scroll container, so the open menu is moved to <body> and restored on close.
function portalActionDropdown(wrap, menu) {
    if (wrap._dropdownMenu) return;
    wrap._dropdownMenu = menu;
    menu._dropdownWrap = wrap;
    menu.classList.add('is-open');
    document.body.appendChild(menu);
}

function closeActionDropdownWrap(wrap) {
    if (!wrap) return;
    wrap.classList.remove('open');
    wrap.querySelector('.action-dropdown-trigger')?.setAttribute('aria-expanded', 'false');
    const menu = wrap._dropdownMenu;
    if (!menu) return;
    menu.classList.remove('is-open');
    menu.removeAttribute('style');
    delete menu._dropdownWrap;
    delete wrap._dropdownMenu;
    wrap.appendChild(menu);
}

function closeAllActionDropdowns(except) {
    document.querySelectorAll('.action-dropdown-menu.is-open').forEach((menu) => {
        const wrap = menu._dropdownWrap;
        // Drop menus whose row was re-rendered by DataTables while the menu was portaled.
        if (!wrap || !wrap.isConnected) {
            menu.remove();
            return;
        }
        if (wrap !== except) closeActionDropdownWrap(wrap);
    });
}

function openActionDropdown(triggerBtn) {
    const wrap = triggerBtn.closest('.action-dropdown-wrap');
    const menu = wrap._dropdownMenu || wrap.querySelector('.action-dropdown-menu');
    const viewportGap = 8;
    const menuGap = 4;

    closeAllActionDropdowns(wrap);

    wrap.classList.add('open');
    triggerBtn.setAttribute('aria-expanded', 'true');
    portalActionDropdown(wrap, menu);

    // Position the menu using fixed coordinates
    const rect = triggerBtn.getBoundingClientRect();
    menu.style.maxHeight = 'none';
    menu.style.top = rect.bottom + menuGap + 'px';
    // The actions column is on the left side in right-to-left languages, so the menu opens towards the right.
    const isRtl = document.documentElement.dir === 'rtl';
    menu.style.left = isRtl ? rect.left + 'px' : 'auto';
    menu.style.right = isRtl ? 'auto' : window.innerWidth - rect.right + 'px';

    requestAnimationFrame(() => {
        const topBar = document.querySelector('.dashboard .top');
        const visibleTop = Math.max(viewportGap, (topBar?.getBoundingClientRect().bottom || 0) + viewportGap);
        const visibleBottom = window.innerHeight - viewportGap;
        const spaceAbove = Math.max(0, rect.top - menuGap - visibleTop);
        const spaceBelow = Math.max(0, visibleBottom - rect.bottom - menuGap);
        const menuHeight = menu.getBoundingClientRect().height;
        const openAbove = menuHeight > spaceBelow && spaceAbove > spaceBelow;
        const availableHeight = openAbove ? spaceAbove : spaceBelow;

        menu.style.maxHeight = availableHeight + 'px';
        menu.style.top = openAbove
            ? rect.top - menuGap - Math.min(menuHeight, availableHeight) + 'px'
            : rect.bottom + menuGap + 'px';
    });
}

function toggleActionDropdown(triggerBtn) {
    const wrap = triggerBtn.closest('.action-dropdown-wrap');
    const isOpen = wrap.classList.contains('open');

    if (isOpen) {
        closeActionDropdownWrap(wrap);
    } else {
        openActionDropdown(triggerBtn);

        // Close on outside click
        const closeHandler = (e) => {
            if (!wrap.contains(e.target) && !wrap._dropdownMenu?.contains(e.target)) {
                closeActionDropdownWrap(wrap);
                document.removeEventListener('click', closeHandler, true);
            }
        };
        setTimeout(() => document.addEventListener('click', closeHandler, true), 0);
    }
}

const actionDropdownHoverQuery = window.matchMedia('(hover: hover) and (pointer: fine)');

document.addEventListener(
    'pointerenter',
    (event) => {
        if (!(event.target instanceof Element)) return;
        if (!actionDropdownHoverQuery.matches || !event.target.matches('.action-dropdown-wrap')) return;
        openActionDropdown(event.target.querySelector('.action-dropdown-trigger'));
    },
    true
);

document.addEventListener(
    'pointerleave',
    (event) => {
        if (!(event.target instanceof Element)) return;
        if (!actionDropdownHoverQuery.matches) return;
        const target = event.target;
        const wrap = target.matches('.action-dropdown-wrap')
            ? target
            : target.matches('.action-dropdown-menu.is-open')
              ? target._dropdownWrap
              : null;
        if (!wrap) return;
        setTimeout(() => {
            if (wrap.matches(':hover') || wrap._dropdownMenu?.matches(':hover')) return;
            closeActionDropdownWrap(wrap);
        }, 100);
    },
    true
);

// The portaled menu is position:fixed, so any scroll/resize detaches it from its trigger.
window.addEventListener(
    'scroll',
    (event) => {
        if (event.target instanceof Element && event.target.closest('.action-dropdown-menu')) return;
        closeAllActionDropdowns();
    },
    true
);
window.addEventListener('resize', () => closeAllActionDropdowns());

// Buttons built as HTML text name their action in data-row-action: the Content-Security-Policy blocks onclick attributes.
const rowActions = {
    saveUser,
    resendUserInvitation,
    resetUserTwoFactor,
    deleteUser,
    openRoomLink,
    disableRecurringInvitation,
    disableRoomReminder,
    joinRoom,
    joinRoomExternal: (id) => joinRoom(id, true),
    updateRow,
    delRow,
    copyRoom,
    shareRoom,
    setRandomRoom,
    sendEmail,
    openServerInvitationModal,
    sendSmSInvitation,
    addRoomToGoogleCalendar,
    addRoomToOutlook,
    downloadRoomIcs,
    openInvitationHistory,
};

document.addEventListener(
    'click',
    (event) => {
        const button = event.target.closest('[data-row-action], .action-dropdown-trigger');
        if (!button) return;
        if (button.matches('.action-dropdown-trigger')) return toggleActionDropdown(button);
        rowActions[button.dataset.rowAction]?.(button.dataset.rowId);
        if (button.matches('.action-dropdown-item')) closeActionDropdown(button);
    },
    true
);

function closeActionDropdown(itemBtn) {
    const menu = itemBtn.closest('.action-dropdown-menu');
    closeActionDropdownWrap(menu?._dropdownWrap || itemBtn.closest('.action-dropdown-wrap'));
}

function initVisibleRowsToolTips() {
    dataTable.rows({ page: 'current' }).every(function () {
        const id = this.node().id;
        if (id) addRowToolTips(id);
    });
}

function setRandomRoom(id) {
    const room = document.getElementById(id + '_room');
    room.value = getUUID4();
    room.dispatchEvent(new Event('input', { bubbles: true }));
    toggleRoomDetails(room.closest('tr'), true);
}

function copyRoom(id) {
    const data = getRowValues(id);
    const roomURL = getRoomURL(data);

    navigator.clipboard.writeText(roomURL).then(
        () => {
            console.log(`The roomURL: ${roomURL} \n has been successfully copied to the clipboard 👍`);
            popupMessage(
                'copyRoom',
                `<br/>
                <div id="qrRoomContainer">
                    <canvas id="qrRoom"></canvas>
                </div>
                <br/>
                <p class="txt-green">${t('client.joinFromYourMobileDevice')}</p>
                <br/>
                <p class="txt-qr">${t('client.noNeedForAppsSimplyCapture')}</p>
                <br/>
                <p class="txt-green">${escapeHtml(roomURL)}</p>`
            );
            makeRoomQR(roomURL);
        },
        (err) => {
            console.error('Could not copy text: ', err);
        }
    );
}

function makeRoomQR(room) {
    const qr = new QRious({
        element: document.getElementById('qrRoom'),
        value: room,
    });
    qr.set({
        size: 256,
    });
}

async function shareRoom(id) {
    const data = getRowValues(id);
    const roomURL = getRoomURL(data, false);
    if (navigator.share) {
        try {
            await navigator.share({ url: roomURL });
        } catch (err) {
            console.error('[Error] navigator share', err);
        }
    } else {
        popupMessage('warning', t('client.navigatorShareIsNotSupportedOn'));
    }
}

function sendEmail(id) {
    const newLine = '%0D%0A%0D%0A';
    const data = getRowValues(id);
    const roomURL = getRoomURL(data, false);
    const emailSubject = t('client.pleaseJoinOurMirotalkTypeVideo', { type: data.type });
    const durationLine = Number.isFinite(data.duration)
        ? t('client.durationDurationNewLine', { duration: formatDurationLabel(data.duration), newLine })
        : '';
    const emailBody = t('client.theMeetingIsScheduledAtNew', {
        newLine,
        date: data.date,
        time: data.time,
        durationLine,
        roomURL,
    });
    document.location = 'mailto:' + data.email + '?subject=' + emailSubject + '&body=' + emailBody;
}

function requirePaidPlan(message) {
    if (user.canUsePaidFeatures) return true;

    Swal.fire({
        position: 'top',
        icon: 'warning',
        title: t('client.upgradeRequired'),
        text: message,
        showCancelButton: true,
        reverseButtons: true,
        confirmButtonText: `<i class="uil uil-tag-alt"></i> ${t('client.viewPlans')}`,
        cancelButtonText: t('client.close'),
        showClass: { popup: 'animate__animated animate__fadeInDown' },
        hideClass: { popup: 'animate__animated animate__fadeOutUp' },
    }).then((result) => {
        if (result.isConfirmed) openURL('/pricing');
    });
    return false;
}

function getRoomCalendarEvent(id) {
    const data = getRowValues(id);
    const savedSchedule = window.__roomSchedule && window.__roomSchedule[id];
    const unchanged = savedSchedule && savedSchedule.date === data.date && savedSchedule.time === data.time;
    const start =
        unchanged && savedSchedule.startAt ? new Date(savedSchedule.startAt) : new Date(`${data.date}T${data.time}:00`);
    if (Number.isNaN(start.getTime())) return null;
    const end = new Date(start.getTime() + (Number(data.duration) || DEFAULT_DURATION_MIN) * 60000);
    const roomUrl = getRoomURL(data, false);
    return {
        data,
        start,
        end,
        roomUrl,
        title: t('client.mirotalkTypeMeetingRoom', { type: data.type, room: data.tag || data.room }),
        description: t('common.joinLink', { url: roomUrl }),
    };
}

function formatCalendarUtc(date) {
    return date
        .toISOString()
        .replace(/[-:]/g, '')
        .replace(/\.\d{3}/, '');
}

function addRoomToGoogleCalendar(id) {
    if (!requirePaidPlan(t('client.calendarIntegrationsAreAvailableOnA'))) return;
    const event = getRoomCalendarEvent(id);
    if (!event) return popupMessage('warning', t('client.saveAValidRoomDateAnd'));
    const params = new URLSearchParams({
        action: 'TEMPLATE',
        text: event.title,
        dates: `${formatCalendarUtc(event.start)}/${formatCalendarUtc(event.end)}`,
        details: event.description,
        location: event.roomUrl,
    });
    openURL(`https://calendar.google.com/calendar/render?${params.toString()}`, true);
}

function addRoomToOutlook(id) {
    if (!requirePaidPlan(t('client.calendarIntegrationsAreAvailableOnA'))) return;
    const event = getRoomCalendarEvent(id);
    if (!event) return popupMessage('warning', t('client.saveAValidRoomDateAnd'));
    const params = new URLSearchParams({
        path: '/calendar/action/compose',
        rru: 'addevent',
        subject: event.title,
        startdt: event.start.toISOString(),
        enddt: event.end.toISOString(),
        body: event.description,
        location: event.roomUrl,
    });
    openURL(`https://outlook.live.com/calendar/0/deeplink/compose?${params.toString()}`, true);
}

function downloadRoomIcs(id) {
    const event = getRoomCalendarEvent(id);
    if (!event) return popupMessage('warning', t('client.saveAValidRoomDateAnd'));
    const escapeIcs = (value) =>
        String(value).replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');
    const content = [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        'PRODID:-//MiroTalk//Room//EN',
        'BEGIN:VEVENT',
        `UID:${event.data.room}-${formatCalendarUtc(event.start)}@mirotalk.local`,
        `DTSTAMP:${new Date()
            .toISOString()
            .replace(/[-:]/g, '')
            .replace(/\.\d{3}/, '')}`,
        `DTSTART:${formatCalendarUtc(event.start)}`,
        `DTEND:${formatCalendarUtc(event.end)}`,
        `SUMMARY:${escapeIcs(event.title)}`,
        `DESCRIPTION:${escapeIcs(event.description)}`,
        `LOCATION:${escapeIcs(event.roomUrl)}`,
        'END:VEVENT',
        'END:VCALENDAR',
    ].join('\r\n');
    const url = URL.createObjectURL(new Blob([content], { type: 'text/calendar;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `${event.data.room || 'mirotalk-meeting'}.ics`;
    link.click();
    URL.revokeObjectURL(url);
}

// Invitation, reminder and subscription states come from the server as identifiers.
function statusLabel(status) {
    return t(`client.status.${status}`, { defaultValue: String(status) });
}

function invitationStatusBadge(status) {
    const badge = document.createElement('span');
    badge.className = `inv-history-badge inv-history-badge-${status || 'unknown'}`;
    badge.textContent = statusLabel(status || 'unknown');
    return badge;
}

function invitationHistoryDate(value) {
    if (!value) return '—';
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString(getLocale());
}

function buildInvitationHistoryContent(data, roomId) {
    const root = document.createElement('div');
    root.className = 'inv-history';

    const summary = document.createElement('div');
    summary.className = 'inv-history-summary';
    const summaryItems = [
        [t('client.attendees'), data.counts.attendees],
        [t('client.accepted'), data.counts.accepted],
        [t('client.awaiting'), data.counts.invited + data.counts.tentative],
        [t('client.delivered'), data.counts.sent],
    ];
    summaryItems.forEach(([label, value]) => {
        const item = document.createElement('div');
        item.className = 'inv-history-stat';
        const number = document.createElement('strong');
        number.textContent = value;
        const text = document.createElement('span');
        text.textContent = label;
        item.append(number, text);
        summary.appendChild(item);
    });
    root.appendChild(summary);

    const attendeeSection = document.createElement('section');
    const attendeeHeading = document.createElement('h3');
    attendeeHeading.textContent = t('client.attendees');
    attendeeSection.appendChild(attendeeHeading);
    if (data.attendees.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'inv-history-empty';
        empty.innerHTML = `<i class="uil uil-envelope-info"></i><span>${t('client.noServerSideInvitationsYet')}</span>`;
        attendeeSection.appendChild(empty);
    } else {
        const tableWrap = document.createElement('div');
        tableWrap.className = 'inv-history-table-wrap';
        const table = document.createElement('table');
        table.className = 'inv-history-table';
        table.innerHTML = `<thead><tr><th>${t('client.recipient')}</th><th>${t('client.response')}</th><th>${t('client.delivery')}</th><th>${t('client.lastActivity')}</th></tr></thead>`;
        const body = document.createElement('tbody');
        data.attendees.forEach((attendee) => {
            const row = document.createElement('tr');
            const email = document.createElement('td');
            email.className = 'inv-history-email';
            email.textContent = attendee.email;
            const response = document.createElement('td');
            const select = document.createElement('select');
            select.className = 'inv-history-response';
            select.dataset.roomId = roomId;
            select.dataset.recipient = attendee.email;
            ['invited', 'accepted', 'tentative', 'declined'].forEach((status) => {
                const option = document.createElement('option');
                option.value = status;
                option.textContent = capitalize(statusLabel(status));
                option.selected = status === attendee.attendeeStatus;
                select.appendChild(option);
            });
            response.appendChild(select);
            const delivery = document.createElement('td');
            delivery.appendChild(invitationStatusBadge(attendee.deliveryStatus));
            const activity = document.createElement('td');
            activity.textContent = invitationHistoryDate(attendee.lastActivityAt);
            if (attendee.lastError) activity.dataset.tippyContent = tServer(attendee.lastError);
            row.append(email, response, delivery, activity);
            body.appendChild(row);
        });
        table.appendChild(body);
        tableWrap.appendChild(table);
        attendeeSection.appendChild(tableWrap);
    }
    root.appendChild(attendeeSection);

    const historySection = document.createElement('details');
    historySection.className = 'inv-history-events';
    historySection.open = data.attendees.length === 0;
    const historySummary = document.createElement('summary');
    historySummary.textContent = t('client.deliveryHistoryValue', { value: data.history.length });
    historySection.appendChild(historySummary);
    if (data.history.length > 0) {
        const list = document.createElement('div');
        list.className = 'inv-history-event-list';
        data.history.forEach((event) => {
            const item = document.createElement('div');
            item.className = 'inv-history-event';
            const icon = document.createElement('i');
            icon.className =
                event.kind === 'cancellation'
                    ? 'uil uil-calendar-slash'
                    : event.kind === 'reminder'
                      ? 'uil uil-bell'
                      : event.kind === 'update'
                        ? 'uil uil-calendar-alt'
                        : 'uil uil-envelope-send';
            const detail = document.createElement('div');
            const title = document.createElement('strong');
            title.textContent = `${statusLabel(event.kind)} · ${event.recipient}`;
            const meta = document.createElement('span');
            meta.textContent = `${invitationHistoryDate(event.sentAt || event.createdAt)} · ${t('client.attemptCount', { count: event.attempts })}`;
            if (event.lastError) meta.dataset.tippyContent = tServer(event.lastError);
            detail.append(title, meta);
            item.append(icon, detail, invitationStatusBadge(event.status));
            list.appendChild(item);
        });
        historySection.appendChild(list);
    }
    root.appendChild(historySection);
    return root;
}

async function openInvitationHistory(id) {
    Swal.fire({
        title: t('client.loadingInvitationHistory'),
        allowOutsideClick: false,
        didOpen: () => Swal.showLoading(),
    });
    try {
        const data = await roomGetInvitationHistory(id);
        const content = buildInvitationHistoryContent(data, id);
        Swal.fire({
            title: data.room.tag || data.room.name || t('client.attendeesHistory2'),
            html: content,
            width: 900,
            confirmButtonText: t('client.close'),
            showClass: { popup: 'animate__animated animate__fadeInDown' },
            hideClass: { popup: 'animate__animated animate__fadeOutUp' },
            didOpen: () => {
                document.querySelectorAll('.inv-history-response').forEach((select) => {
                    select.addEventListener('change', async () => {
                        const previous = select.dataset.previous || 'invited';
                        select.disabled = true;
                        try {
                            await roomSetAttendeeStatus(select.dataset.roomId, {
                                recipient: select.dataset.recipient,
                                status: select.value,
                            });
                            select.dataset.previous = select.value;
                            select.classList.add('is-saved');
                            setTimeout(() => select.classList.remove('is-saved'), 1200);
                        } catch (error) {
                            select.value = previous;
                            Swal.showValidationMessage(tServer(error.response?.data?.message || error.message));
                        } finally {
                            select.disabled = false;
                        }
                    });
                    select.dataset.previous = select.value;
                });
            },
        });
    } catch (error) {
        popupMessage('error', tServer(error.response?.data?.message) || t('client.unableToLoadInvitationHistory'));
    }
}

// Server-side invitation flow (shown only when EMAIL_INVITATION_SERVER_SIDE=true).
// Opens a Swal modal accepting a single recipient, a comma/newline-separated list,
// or a CSV upload. Sends to the backend which queues + dispatches via SMTP.
// Markup lives in <template id="srvInvTemplate"> in client.html; styles in client.css.
function openServerInvitationModal(id) {
    // In SaaS mode, server-side invitations require an active paid plan.
    // Nudge demo/free users to the pricing page instead of opening the form.
    if (!requirePaidPlan(t('client.sendingInvitationsDirectlyFromTheServer'))) return;

    const data = getRowValues(id);
    const maxRecipients = (config.EMAIL_INVITATION && config.EMAIL_INVITATION.maxRecipients) || 50;
    const defaultSubject = t('client.pleaseJoinOurMirotalkTypeVideo', { type: data.type });
    const defaultRecipients = data.email ? data.email : '';

    // Clone the template and populate dynamic fields via DOM APIs (safe from XSS).
    const tpl = document.getElementById('srvInvTemplate');
    const formNode = tpl.content.firstElementChild.cloneNode(true);
    formNode.querySelector('[data-srv-inv-max]').textContent = maxRecipients;
    formNode.querySelector('#srvInvRecipients').value = defaultRecipients;
    formNode.querySelector('#srvInvSubject').value = defaultSubject;

    // Show the recurring toggle only when the feature is enabled server-side
    // and the row already has a scheduled date+time (required for weekly cadence).
    const recurringEnabled = !!(config.EMAIL_INVITATION && config.EMAIL_INVITATION.recurring);
    const recurringRow = formNode.querySelector('#srvInvRecurringRow');
    const existingRecurring = (window.__roomRecurring && window.__roomRecurring[id]) || null;
    if (recurringEnabled && data.date && data.time) {
        recurringRow.hidden = false;
        if (existingRecurring) {
            formNode.querySelector('#srvInvRecurring').checked = true;
        }
    }

    const remindersEnabled = !!(config.EMAIL_INVITATION && config.EMAIL_INVITATION.reminders);
    const reminderRow = formNode.querySelector('#srvInvReminderRow');
    const existingReminder = (window.__roomReminder && window.__roomReminder[id]) || null;
    if (remindersEnabled && data.date && data.time) {
        reminderRow.hidden = false;
        if (existingReminder) {
            const existingOffset = Number(existingReminder.offsetMinutes);
            if ([10, 60, 1440].includes(existingOffset)) {
                formNode.querySelector('#srvInvReminder').value = String(existingOffset);
            } else if (existingOffset) {
                formNode.querySelector('#srvInvReminder').value = 'custom';
                formNode.querySelector('#srvInvReminderCustom').value = String(existingOffset);
                formNode.querySelector('#srvInvReminderCustomRow').hidden = false;
            }
        }
    }

    Swal.fire({
        allowOutsideClick: false,
        allowEscapeKey: false,
        position: 'top',
        title: t('client.sendInvitation'),
        width: 640,
        showCancelButton: true,
        reverseButtons: true,
        confirmButtonText: t('client.sendInvitations'),
        cancelButtonText: t('common.cancel'),
        showClass: { popup: 'animate__animated animate__fadeInDown' },
        hideClass: { popup: 'animate__animated animate__fadeOutUp' },
        html: formNode,
        didOpen: () => {
            const csvInput = document.getElementById('srvInvCsv');
            const recipientsArea = document.getElementById('srvInvRecipients');
            const dropZone = document.getElementById('srvInvDrop');
            const dropFileLabel = document.getElementById('srvInvDropFile');
            const reminderSelect = document.getElementById('srvInvReminder');
            const reminderCustomRow = document.getElementById('srvInvReminderCustomRow');

            if (reminderSelect) {
                reminderSelect.addEventListener('change', () => {
                    reminderCustomRow.hidden = reminderSelect.value !== 'custom';
                    if (!reminderCustomRow.hidden) document.getElementById('srvInvReminderCustom').focus();
                });
            }

            const importCsvFile = (file) => {
                if (!file) return;
                dropFileLabel.textContent = t('client.loadedName', { name: file.name });
                const reader = new FileReader();
                reader.onload = (ev) => {
                    const text = String(ev.target.result || '');
                    // Naively extract anything that looks like an email from the CSV.
                    const matches = text.match(/[\w.+-]+@[\w-]+\.[\w.-]+/g) || [];
                    const existing = recipientsArea.value.trim();
                    recipientsArea.value = existing ? `${existing}\n${matches.join('\n')}` : matches.join('\n');
                };
                reader.readAsText(file);
            };

            csvInput.addEventListener('change', (e) => {
                const file = e.target.files && e.target.files[0];
                importCsvFile(file);
            });

            ['dragenter', 'dragover'].forEach((evt) =>
                dropZone.addEventListener(evt, (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    dropZone.classList.add('is-dragover');
                })
            );
            ['dragleave', 'drop'].forEach((evt) =>
                dropZone.addEventListener(evt, (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    dropZone.classList.remove('is-dragover');
                })
            );
            dropZone.addEventListener('drop', (e) => {
                const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
                if (!file) return;
                // Reflect the dropped file in the native input for consistency.
                try {
                    const dt = new DataTransfer();
                    dt.items.add(file);
                    csvInput.files = dt.files;
                } catch (_) {
                    /* DataTransfer not assignable in some browsers — ignore */
                }
                importCsvFile(file);
            });
        },
        preConfirm: () => {
            const recipients = document.getElementById('srvInvRecipients').value.trim();
            const subject = document.getElementById('srvInvSubject').value.trim();
            const message = document.getElementById('srvInvMessage').value;
            const recurringEl = document.getElementById('srvInvRecurring');
            const recurring = !!(recurringEl && recurringEl.checked);
            const reminderEl = document.getElementById('srvInvReminder');
            const customReminderEl = document.getElementById('srvInvReminderCustom');
            const reminderOffset =
                reminderEl && reminderEl.value === 'custom'
                    ? Number(customReminderEl.value)
                    : reminderEl && reminderEl.value
                      ? Number(reminderEl.value)
                      : null;
            if (!recipients) {
                Swal.showValidationMessage(t('client.pleaseEnterAtLeastOneRecipient'));
                return false;
            }
            if (
                reminderEl &&
                reminderEl.value === 'custom' &&
                (!Number.isInteger(reminderOffset) || reminderOffset < 1 || reminderOffset > 10080)
            ) {
                Swal.showValidationMessage(t('client.customReminderMustBeBetween1'));
                return false;
            }
            return { recipients, subject, message, recurring, reminderOffset };
        },
    }).then((result) => {
        if (!result.isConfirmed || !result.value) return;
        const payload = {
            roomId: id,
            recipients: result.value.recipients,
            subject: result.value.subject || undefined,
            message: result.value.message || undefined,
        };
        const recurringRequested = !!result.value.recurring;
        const reminderOffset = result.value.reminderOffset;
        saveRoomValues(id, data)
            .then(() => roomSendInvitation(payload))
            .then(async (res) => {
                console.log('[API] - ROOM INVITATION RESPONSE', res);
                const queued = res.queued || 0;
                const invalid = (res.invalid && res.invalid.length) || 0;
                const blocked = (res.blocked && res.blocked.length) || 0;
                const duplicates = res.duplicates || 0;

                // If recurring was requested, enable it BEFORE showing the success popup
                // so we can consolidate the result into a single message (avoids the
                // success modal being replaced/overridden by the recurring toast).
                let recurringLine = '';
                if (recurringRequested) {
                    try {
                        const r = await roomSetRecurring(id, {
                            enabled: true,
                            recipients: payload.recipients,
                            subject: payload.subject,
                            message: payload.message,
                        });
                        console.log('[API] - RECURRING ENABLED', r);
                        recurringLine = `<br/><b>${t('client.recurringWeeklyInvitationEnabled')}</b>`;
                        refreshRoomRow(id);
                    } catch (err) {
                        console.error('[API] - RECURRING ENABLE ERROR', err);
                        const m = tServer(err.response?.data?.message || err.message);
                        recurringLine = `<br/><b style="color:#d33">${t('client.recurringEnableFailed')}</b> ${m}`;
                    }
                }

                let reminderLine = '';
                if (reminderOffset) {
                    try {
                        const meetingDate = new Date(`${data.date}T${data.time}:00`);
                        const reminderResponse = await roomSetReminder(id, {
                            enabled: true,
                            offsetMinutes: reminderOffset,
                            timezoneOffset: meetingDate.getTimezoneOffset(),
                            timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
                            recipients: payload.recipients,
                            message: payload.message,
                        });
                        console.log('[API] - REMINDER ENABLED', reminderResponse);
                        reminderLine = `<br/><b>${t('client.reminderScheduledFor', { offset: formatReminderOffset(reminderOffset) })}</b>`;
                        refreshRoomRow(id);
                    } catch (err) {
                        console.error('[API] - REMINDER ENABLE ERROR', err);
                        const message = tServer(err.response?.data?.message || err.message);
                        reminderLine = `<br/><b style="color:#d33">${t('client.reminderScheduleFailed')}</b> ${message}`;
                    }
                } else if (existingReminder) {
                    try {
                        await roomSetReminder(id, { enabled: false });
                        reminderLine = `<br/><b>${t('client.previousReminderCanceled')}</b>`;
                        refreshRoomRow(id);
                    } catch (err) {
                        console.error('[API] - REMINDER DISABLE ERROR', err);
                        const message = tServer(err.response?.data?.message || err.message);
                        reminderLine = `<br/><b style="color:#d33">${t('client.reminderCancelFailedLabel')}</b> ${message}`;
                    }
                }

                if (queued > 0) {
                    popupMessage(
                        'success',
                        `${t('client.invitationsQueued', { count: queued })}<br/>` +
                            (invalid ? `${t('client.invalidInvalid', { invalid })}<br/>` : '') +
                            (blocked ? `${t('client.blockedBlocked', { blocked })}<br/>` : '') +
                            (duplicates ? t('client.duplicatesDuplicates', { duplicates }) : '') +
                            recurringLine +
                            reminderLine
                    );
                } else {
                    popupMessage(
                        'warning',
                        (tServer(res.message) || t('client.noInvitationsQueued')) + recurringLine + reminderLine
                    );
                }
            })
            .catch((err) => {
                console.error('[API] - ROOM INVITATION ERROR', err);
                const data = err.response?.data || {};
                if (data.code === 'SUBSCRIPTION_REQUIRED') {
                    user.canUsePaidFeatures = false;
                    Swal.fire({
                        position: 'top',
                        icon: 'warning',
                        title: t('client.upgradeRequired'),
                        text: tServer(data.message) || t('client.thisFeatureIsAvailableOnA'),
                        showCancelButton: true,
                        reverseButtons: true,
                        confirmButtonText: `<i class="uil uil-tag-alt"></i> ${t('client.viewPlans')}`,
                        cancelButtonText: t('client.close'),
                        showClass: { popup: 'animate__animated animate__fadeInDown' },
                        hideClass: { popup: 'animate__animated animate__fadeOutUp' },
                    }).then((result) => {
                        if (result.isConfirmed) openURL('/pricing');
                    });
                    return;
                }
                const msg = tServer(data.message || err.message);
                popupMessage('error', t('client.failedToSendInvitationsMessage', { message: msg }));
            });
    });
}

function sendSmSInvitation(id) {
    const data = getRowValues(id);
    Swal.fire({
        allowOutsideClick: false,
        allowEscapeKey: false,
        showCancelButton: true,
        reverseButtons: true,
        imageUrl: '../Images/sms.png',
        title: t('client.smsInvitation'),
        position: 'top',
        input: 'text',
        inputPlaceholder: t('client.enterPhoneNumberPrefixNumber'),
        inputValue: `${data.phone}`,
        confirmButtonText: t('client.sendSms'),
        cancelButtonText: t('common.cancel'),
        showClass: { popup: 'animate__animated animate__fadeInDown' },
        hideClass: { popup: 'animate__animated animate__fadeOutUp' },
        inputValidator: async (phoneNumber) => {
            if (!phoneNumber) return t('client.pleaseEnterPhoneNumber');
            smsSend({ roomId: id, toNumber: phoneNumber })
                .then((res) => {
                    console.log('[API] - SMS INVITATION RESPONSE', res);
                    if (res.message) {
                        popupMessage('warning', tServer(res.message));
                    } else {
                        popupMessage('success', t('client.smsMeetingInvitationSentSid', { sid: res.sid }));
                    }
                })
                .catch((err) => {
                    console.error('[API] - SMS INVITATION ERROR', err);
                    popupMessage(
                        'error',
                        t('client.apiSmsInvitationErrorMessage', {
                            message: tServer(err.response?.data?.message || err.message),
                        })
                    );
                });
        },
    });
}

function joinRoom(id, external = false) {
    const data = getRowValues(id);
    const roomURL = getOwnJoinURL(data);
    if (external) {
        openURL(roomURL, true);
    } else {
        switch (data.type) {
            case 'P2P':
                p2pIframe.setAttribute('src', roomURL);
                navShow([p2p]);
                break;
            case 'SFU':
                sfuIframe.setAttribute('src', roomURL);
                navShow([sfu]);
                break;
            case 'C2C':
                c2cIframe.setAttribute('src', roomURL);
                navShow([c2c]);
                break;
            case 'BRO':
                broIframe.setAttribute('src', roomURL);
                navShow([bro]);
                break;
            case 'CME':
                cmeIframe.setAttribute('src', roomURL);
                navShow([cme]);
                break;
            case 'LK':
                lkIframe.setAttribute('src', roomURL);
                navShow([lk]);
                break;
            default:
                break;
        }
    }
}

function updateRow(id) {
    const data = getRowValues(id);
    const saveBtn = document.getElementById(`${id}_save`);
    let saved = false;

    if (saveBtn) btnLoading(saveBtn);

    saveRoomValues(id, data)
        .then((res) => {
            console.log('[API] - UPDATE ROW RESPONSE', res);
            if (res.message) {
                popupMessage('warning', tServer(res.message));
            } else {
                popupMessage('toast', t('client.dataSavedSuccessfully'));
                saved = true;
                debouncedLoadStats();
                flashRow(document.getElementById(id));
            }
        })
        .catch((err) => {
            console.log('[API] - UPDATE ROW ERROR', err);
            if (err.response?.data?.code === 'ROOM_LOCKED') {
                popupMessage('warning', tServer(err.response.data.message));
                refreshRoomRow(id);
                return;
            }
            popupMessage(
                'error',
                t('client.apiUpdateRowErrorMessage', { message: tServer(err.response?.data?.message || err.message) })
            );
            loadRooms({ keepUnsaved: true }).catch(showRoomsLoadError);
        })
        .finally(() => {
            if (saveBtn) {
                btnReset(saveBtn);
                if (saved) saveBtn.classList.remove('has-unsaved-changes');
            }
        });
}

function markRoomRowDirty(event) {
    const field = event.target.closest('#myTableBody input');
    if (!field || field.readOnly || field.disabled) return;
    const row = field.closest('tr');
    if (!row || !row.id) return;
    document.getElementById(`${row.id}_save`)?.classList.add('has-unsaved-changes');
}

myTableBody.addEventListener('input', markRoomRowDirty);
myTableBody.addEventListener('change', markRoomRowDirty);

function delRow(id) {
    const dataTableTR = document.getElementById(id);
    const recurring = (window.__roomRecurring && window.__roomRecurring[id]) || null;
    if (recurring) {
        Swal.fire({
            position: 'top',
            icon: 'warning',
            title: t('client.recurringInvitationActive'),
            text: t('client.disableRecurringInvitationsBeforeDeletingThis'),
            confirmButtonText: t('client.disableRecurring2'),
            showCancelButton: true,
            focusCancel: true,
            customClass: { confirmButton: 'swal-action-danger' },
            reverseButtons: true,
            cancelButtonText: t('common.cancel'),
            showClass: { popup: 'animate__animated animate__fadeInDown' },
            hideClass: { popup: 'animate__animated animate__fadeOutUp' },
        }).then((r) => {
            if (r.isConfirmed) {
                // After disabling recurring, chain straight into the delete confirm
                // so the user doesn't have to click Delete again.
                disableRecurringInvitation(id, { skipConfirm: true, onSuccess: () => confirmDeleteRoom(id) });
            }
        });
        return;
    }
    confirmDeleteRoom(id);
}

function getRoomLink(id, kind) {
    return window.__roomLinks?.[id]?.[kind] || null;
}

// Booked meetings that have not ended yet: deleting their room cancels them.
function getActiveRoomBooking(id) {
    const booking = getRoomLink(id, 'booking');
    return booking && new Date(booking.endAt) > new Date() ? booking : null;
}

function linkedDeleteWarning(roomIds) {
    const bookings = roomIds.filter((id) => getActiveRoomBooking(id)).length;
    const events = roomIds.filter((id) => getRoomLink(id, 'event')).length;
    let warning = '';
    if (bookings) warning += ` ${t('client.deleteCancelsBookings', { count: bookings })}`;
    if (events) warning += ` ${t('client.deleteRemovesEvents', { count: events })}`;
    return warning;
}

function openRoomLink(id) {
    const booking = getRoomLink(id, 'booking');
    const event = getRoomLink(id, 'event');
    if (booking) {
        navShow([dsAvailability], navAvailability);
        window.showManagedBooking?.(booking.id);
    } else if (event) {
        navShow([dsEvents], navEvents);
        window.showManagedEvent?.(event.id);
    }
}

function findLinkedRoomId(kind, linkId) {
    return Object.keys(window.__roomLinks || {}).find((id) => getRoomLink(id, kind)?.id === linkId);
}

// Canceling a booking or deleting an event deletes its room on the server, so drop the row too.
function removeLinkedRoomRow(kind, linkId) {
    const id = findLinkedRoomId(kind, linkId);
    if (!id) return;
    delete window.__roomLinks[id];
    dataTable.row(`#${id}`).remove().draw();
    toggleRoomsList(dataTable.rows().count() > 0);
    debouncedLoadStats();
}

// Event titles allow more characters than room titles and are locked here, so they are not sent back.
function saveRoomValues(id, data) {
    if (!getRoomLink(id, 'event')) return roomUpdate(id, data);
    const { tag, ...values } = data;
    return roomUpdate(id, values);
}

async function cancelBookedRoom(booking) {
    const result = await confirmBookingCancellation();
    if (!result.isConfirmed) return;
    try {
        await bookingDelete(booking.id, result.value.trim());
        removeLinkedRoomRow('booking', booking.id);
        popupMessage('toast', t('common.bookingCanceled'));
    } catch (err) {
        console.log('[API] - CANCEL BOOKED ROOM ERROR', err);
        popupMessage('error', tServer(err.response?.data?.message) || t('client.unableToCancelTheBooking'));
    }
}

function confirmDeleteRoom(id) {
    const booking = getActiveRoomBooking(id);
    if (booking) {
        cancelBookedRoom(booking);
        return;
    }
    Swal.fire({
        allowOutsideClick: false,
        allowEscapeKey: false,
        position: 'top',
        icon: 'warning',
        title: t('client.deleteRoom'),
        text: `${t('client.deleteRoomConfirm')}${linkedDeleteWarning([id])}`,
        showCancelButton: true,
        focusCancel: true,
        customClass: { confirmButton: 'swal-action-danger' },
        reverseButtons: true,
        confirmButtonText: t('client.deleteRoom'),
        cancelButtonText: t('client.keepRoom'),
        showClass: { popup: 'animate__animated animate__fadeInDown' },
        hideClass: { popup: 'animate__animated animate__fadeOutUp' },
    }).then((result) => {
        if (result.isConfirmed) {
            roomDelete(id)
                .then((res) => {
                    console.log('[API] - DELETE ROW RESPONSE', res);
                    dataTable.row(`#${id}`).remove().draw();
                    toggleRoomsList(dataTable.rows().count() > 0);
                    debouncedLoadStats();
                })
                .catch((err) => {
                    console.log('[API] - DELETE ROW ERROR', err);
                    const data = err && err.response && err.response.data;
                    if (data && data.code === 'RECURRING_ACTIVE') {
                        popupMessage('warning', tServer(data.message));
                        return;
                    }
                    popupMessage('error', t('client.apiDeleteRowErrorMessage', { message: tServer(err.message) }));
                });
        }
    });
}

/**
 * Re-fetch a single room and refresh its row in the DataTable (incl. recurring state).
 * Falls back silently if the row is missing (e.g. after delete) or the fetch fails.
 */
function refreshRoomRow(id) {
    return roomGet(id)
        .then((obj) => {
            const tableRow = getRow(obj);
            if (!tableRow) return;
            const today = new Date().toISOString().split('T')[0];
            const existing = dataTable.row(`#${id}`);
            if (existing && existing.node()) {
                existing.remove();
            }
            const rowNode = dataTable.row.add(tableRow).node();
            rowNode.id = obj._id;
            if (obj.date < today) rowNode.classList.add('room-past');
            else if (obj.date === today) rowNode.classList.add('room-today');
            dataTable.draw(false);
            try {
                initVisibleRowsFlatpickr();
            } catch (_) {
                /* flatpickr init may be a no-op for non-visible rows */
            }
        })
        .catch((err) => {
            console.warn('[API] - refreshRoomRow failed', err && err.message);
        });
}

/**
 * Disable the weekly recurring invitation for a room.
 * Updates the cached state and re-renders the affected row so the indicator/menu reflect it.
 */
function disableRecurringInvitation(id, options = {}) {
    const { skipConfirm = false, onSuccess } = options;

    const performDisable = () => {
        roomSetRecurring(id, { enabled: false })
            .then((res) => {
                console.log('[API] - RECURRING DISABLED', res);
                if (window.__roomRecurring) window.__roomRecurring[id] = null;
                popupMessage('toast', t('client.recurringInvitationDisabled'));
                refreshRoomRow(id);
                if (typeof onSuccess === 'function') onSuccess();
            })
            .catch((err) => {
                console.error('[API] - RECURRING DISABLE ERROR', err);
                const m = tServer(err.response?.data?.message || err.message);
                popupMessage('error', t('client.failedToDisableRecurringMessage', { message: m }));
            });
    };

    if (skipConfirm) {
        performDisable();
        return;
    }

    Swal.fire({
        position: 'top',
        icon: 'question',
        title: t('client.disableRecurringInvitation'),
        text: t('client.noFurtherWeeklyInvitationEmailsWill'),
        showCancelButton: true,
        focusCancel: true,
        customClass: { confirmButton: 'swal-action-danger' },
        reverseButtons: true,
        confirmButtonText: t('client.disableRecurring2'),
        cancelButtonText: t('client.keepRecurring'),
        showClass: { popup: 'animate__animated animate__fadeInDown' },
        hideClass: { popup: 'animate__animated animate__fadeOutUp' },
    }).then((result) => {
        if (result.isConfirmed) performDisable();
    });
}

function formatReminderOffset(offsetMinutes) {
    if (offsetMinutes === 10) return t('client.n10MinutesBeforeTheMeeting');
    if (offsetMinutes === 60) return t('client.n1HourBeforeTheMeeting');
    if (offsetMinutes === 1440) return t('client.n1DayBeforeTheMeeting');
    return t('client.offsetMinutesBeforeTheMeeting', { offsetMinutes: formatDurationLabel(offsetMinutes) });
}

function disableRoomReminder(id) {
    Swal.fire({
        position: 'top',
        icon: 'question',
        title: t('client.cancelMeetingReminder'),
        text: t('client.theScheduledReminderEmailWillNot'),
        showCancelButton: true,
        focusCancel: true,
        customClass: { confirmButton: 'swal-action-danger' },
        reverseButtons: true,
        confirmButtonText: t('client.cancelReminder'),
        cancelButtonText: t('client.keepReminder'),
    }).then((result) => {
        if (!result.isConfirmed) return;
        roomSetReminder(id, { enabled: false })
            .then(() => {
                if (window.__roomReminder) window.__roomReminder[id] = null;
                popupMessage('toast', t('client.meetingReminderCanceled'));
                refreshRoomRow(id);
            })
            .catch((err) => {
                const message = tServer(err.response?.data?.message || err.message);
                popupMessage('error', t('client.failedToCancelReminderMessage', { message }));
            });
    });
}

function getActiveFilter() {
    const active = document.querySelector('.filter-chip.active');
    return active ? active.dataset.filter : 'all';
}

function delAllRows() {
    if (dataTable.rows().count() === 0) return;
    const filter = getActiveFilter();
    // One sentence per filter: "today's" or "past" cannot be dropped into a translated sentence.
    const filterKey = ['today', 'upcoming', 'past', 'booked', 'events'].includes(filter) ? filter : 'all';
    const roomIds = [];
    dataTable.rows(filter === 'all' ? {} : { search: 'applied' }).every(function () {
        roomIds.push(this.node().id);
    });

    Swal.fire({
        allowOutsideClick: false,
        allowEscapeKey: false,
        position: 'top',
        icon: 'warning',
        title: t(`client.deleteRoomsTitle.${filterKey}`),
        text: `${t(`client.deleteRoomsConfirm.${filterKey}`)}${linkedDeleteWarning(roomIds)}`,
        showCancelButton: true,
        focusCancel: true,
        customClass: { confirmButton: 'swal-action-danger' },
        reverseButtons: true,
        confirmButtonText: t('client.deleteRooms'),
        cancelButtonText: t('client.keepRooms'),
        showClass: { popup: 'animate__animated animate__fadeInDown' },
        hideClass: { popup: 'animate__animated animate__fadeOutUp' },
    }).then((result) => {
        if (result.isConfirmed) {
            if (filter === 'all') {
                roomDeleteFindBy(userId)
                    .then((res) => {
                        console.log('[API] - DELETE ALL ROWS RESPONSE', res);
                        dataTable.clear().draw();
                        toggleRoomsList(false);
                        debouncedLoadStats();
                    })
                    .catch((err) => {
                        console.log('[API] - DELETE ALL ROWS ERROR', err);
                        popupMessage('error', t('client.apiDeleteAllErrorMessage', { message: tServer(err.message) }));
                    });
            } else {
                const rowIds = [];
                dataTable.rows({ search: 'applied' }).every(function () {
                    rowIds.push(this.node().id);
                });
                if (rowIds.length === 0) {
                    popupMessage('info', t(`client.noRoomsToDelete.${filterKey}`));
                    return;
                }
                Promise.all(rowIds.map((id) => roomDelete(id)))
                    .then(() => {
                        console.log(`[API] - DELETE ${filterKey.toUpperCase()} ROWS RESPONSE`, rowIds);
                        rowIds.forEach((id) => dataTable.row(`#${id}`).remove());
                        dataTable.draw();
                        toggleRoomsList(dataTable.rows().count() > 0);
                        debouncedLoadStats();
                    })
                    .catch((err) => {
                        console.log(`[API] - DELETE ${filterKey.toUpperCase()} ROWS ERROR`, err);
                        popupMessage('error', t('client.apiDeleteErrorMessage', { message: tServer(err.message) }));
                    });
            }
        }
    });
}

function removeRow(id) {
    dataTable.row(`#${id}`).remove().draw();
}

function setAccountDate(input, value) {
    const date = value ? new Date(value) : null;
    const isValid = date && !Number.isNaN(date.getTime());
    input.value = isValid
        ? date.toLocaleString(getLocale(), { dateStyle: 'medium', timeStyle: 'short' })
        : value || '-';
    input.title = value || '';
}

function getMyAccount() {
    userGetMe()
        .then((res) => {
            console.log('[API] - USER GET RESPONSE', res);
            if (res.message) {
                popupMessage('warning', tServer(res.message));
            } else {
                accountID.value = res._id;
                accountID.title = res._id || '';
                accountEmail.value = res.email;
                accountUsername.value = res.username;
                setAccountDate(accountCreatedAt, res.createdAt);
                setAccountDate(accountUpdatedAt, res.updatedAt);
                accountServicesAllowed.value = res.allow;
                accountRoomsAllowed.value = res.allowedRooms;
                accountRole.value = res.role === 'admin' ? t('client.admin') : t('client.guest');
                accountRoleIcon.innerHTML =
                    res.role === 'admin'
                        ? '<i class="uil uil-shield-check admin-role-icon"></i>'
                        : '<i class="uil uil-user"></i>';
                accountChangePassword.classList.toggle('hidden', isOidcMode);
                loadBilling();
                window.loadTwoFactorStatus?.();
                toggleAccount();
            }
        })
        .catch((err) => {
            console.error('[API] - USER GET ERROR', err);
            popupMessage('error', t('client.userGetErrorMessage', { message: tServer(err.message) }));
        });
}

function loadBilling() {
    // Billing is only relevant when the server runs in SaaS mode.
    if (!config || !config.SAAS || !config.SAAS.enabled) {
        accountBillingSection.classList.add('hidden');
        return;
    }

    getBilling()
        .then((res) => {
            if (res.message) {
                accountBillingSection.classList.add('hidden');
                return;
            }

            accountBillingSection.classList.remove('hidden');

            if (res.subscriptionType === 'lifetime') {
                accountPlan.textContent = t('client.lifetimeLicense');
                setBillingStatus(
                    res.active
                        ? t('client.active')
                        : capitalize(res.subscriptionStatus && statusLabel(res.subscriptionStatus)) ||
                              t('client.inactive'),
                    res.active ? 'active' : 'inactive'
                );
                accountRenewalField.classList.add('hidden');
            } else if (['monthly', 'yearly'].includes(res.subscriptionType)) {
                const canceled = res.subscriptionStatus === 'canceled';
                accountPlan.textContent = res.subscriptionType === 'yearly' ? t('common.annual') : t('common.monthly');
                setBillingStatus(
                    res.subscriptionCancelAtPeriodEnd
                        ? t('client.ending')
                        : canceled
                          ? t('client.canceled')
                          : res.active
                            ? t('client.active')
                            : capitalize(res.subscriptionStatus && statusLabel(res.subscriptionStatus)) ||
                              t('client.inactive'),
                    res.subscriptionCancelAtPeriodEnd ? 'ending' : res.active ? 'active' : 'inactive'
                );
                accountRenewalField.classList.remove('hidden');
                document.getElementById('account-renewal-label').textContent = res.subscriptionCancelAtPeriodEnd
                    ? t('client.cancelsOn')
                    : canceled
                      ? t('client.endedOn')
                      : t('client.renewsOn');
                accountRenewal.textContent = res.subscriptionExpiresAt
                    ? new Date(res.subscriptionExpiresAt).toLocaleDateString(getLocale())
                    : '-';
            } else {
                accountPlan.textContent = t('common.noActivePlan');
                setBillingStatus(t('client.inactive'), 'inactive');
                accountRenewalField.classList.add('hidden');
            }

            accountManageSubscription.innerHTML =
                res.subscriptionType === 'lifetime'
                    ? `<i class="uil uil-receipt"></i> ${t('client.billingAndInvoices')}`
                    : `<i class="uil uil-cog"></i> ${t('common.manageBilling')}`;
            accountUpgradeSubscription.classList.toggle(
                'hidden',
                !res.active || !['monthly', 'yearly'].includes(res.subscriptionType)
            );
            accountManageSubscription.classList.toggle('hidden', !res.hasBillingAccount);
        })
        .catch((err) => {
            console.error('[API] - BILLING GET ERROR', err);
            accountBillingSection.classList.add('hidden');
        });
}

function setBillingStatus(label, state) {
    accountSubStatus.textContent = label;
    accountSubStatus.classList.remove('is-active', 'is-ending', 'is-inactive');
    accountSubStatus.classList.add(`is-${state}`);
}

function capitalize(value) {
    if (!value) return value;
    return value.charAt(0).toUpperCase() + value.slice(1);
}

function manageSubscription() {
    accountManageSubscription.disabled = true;
    stripePortal()
        .then((res) => {
            if (res && res.url) {
                window.location.href = res.url;
            } else {
                popupMessage('error', t('client.unableToOpenTheBillingPortal'));
                accountManageSubscription.disabled = false;
            }
        })
        .catch((err) => {
            const message = tServer(err?.response?.data?.message) || t('client.unableToOpenTheBillingPortal');
            popupMessage('error', message);
            accountManageSubscription.disabled = false;
        });
}

function delMyAccount() {
    Swal.fire({
        allowOutsideClick: false,
        allowEscapeKey: false,
        position: 'top',
        icon: 'warning',
        title: t('common.deleteYourAccount'),
        text: t('common.thisPermanentlyDeletesYourAccountAnd'),
        showCancelButton: true,
        focusCancel: true,
        customClass: { confirmButton: 'swal-action-danger' },
        reverseButtons: true,
        confirmButtonText: t('client.deleteMyAccount'),
        cancelButtonText: t('client.keepMyAccount'),
        showClass: { popup: 'animate__animated animate__fadeInDown' },
        hideClass: { popup: 'animate__animated animate__fadeOutUp' },
    }).then((result) => {
        if (result.isConfirmed) {
            userDelete(userId)
                .then((res) => {
                    console.log('[API] - USER DELETE RESPONSE', res);
                    logout();
                })
                .catch((err) => {
                    console.log('[API] - USER DELETE ERROR', err);
                    popupMessage('error', t('client.apiUserDeleteErrorMessage', { message: tServer(err.message) }));
                });
        }
    });
}

function changeMyPassword() {
    Swal.fire({
        allowOutsideClick: false,
        allowEscapeKey: true,
        position: 'top',
        icon: 'info',
        title: t('client.changePassword'),
        html: `
            <div class="change-password-form">
                <div>
                    <label>${t('client.currentPassword')}</label>
                    <div class="password-input-wrap">
                        <input type="password" id="swal-current-password" class="swal2-input" placeholder="${t('common.currentPassword')}">
                        <button type="button" class="password-action-btn swal-toggle-pw" data-tippy-content="${t('common.showPassword')}" aria-label="${t('common.showPassword')}"><i class="uil uil-eye"></i></button>
                    </div>
                </div>
                <div>
                    <label>${t('common.newPassword')}</label>
                    <div class="password-input-wrap">
                        <input type="password" id="swal-new-password" class="swal2-input" placeholder="${t('client.newPasswordMin6Chars')}">
                        <button type="button" class="password-action-btn swal-toggle-pw" data-tippy-content="${t('common.showPassword')}" aria-label="${t('common.showPassword')}"><i class="uil uil-eye"></i></button>
                    </div>
                </div>
                <div>
                    <label>${t('client.confirmNewPassword')}</label>
                    <div class="password-input-wrap">
                        <input type="password" id="swal-confirm-password" class="swal2-input" placeholder="${t('common.confirmNewPassword')}">
                        <button type="button" class="password-action-btn swal-toggle-pw" data-tippy-content="${t('common.showPassword')}" aria-label="${t('common.showPassword')}"><i class="uil uil-eye"></i></button>
                    </div>
                </div>
            </div>
        `,
        didOpen: () => {
            document.querySelectorAll('.swal-toggle-pw').forEach((btn) => {
                btn.addEventListener('click', () => {
                    const input = btn.parentElement.querySelector('input');
                    togglePasswordVisibility(input, btn);
                });
            });
        },
        showCancelButton: true,
        reverseButtons: true,
        confirmButtonText: `<i class="uil uil-check-circle"></i> ${t('client.changePassword2')}`,
        cancelButtonText: t('common.cancel'),
        showClass: { popup: 'animate__animated animate__fadeInDown' },
        hideClass: { popup: 'animate__animated animate__fadeOutUp' },
        preConfirm: () => {
            const currentPassword = document.getElementById('swal-current-password').value;
            const newPassword = document.getElementById('swal-new-password').value;
            const confirmPassword = document.getElementById('swal-confirm-password').value;
            if (!currentPassword || !newPassword || !confirmPassword) {
                Swal.showValidationMessage(t('client.allFieldsAreRequired'));
                return false;
            }
            if (newPassword.length < 6) {
                Swal.showValidationMessage(t('client.newPasswordMustBeAtLeast'));
                return false;
            }
            if (newPassword !== confirmPassword) {
                Swal.showValidationMessage(t('client.newPasswordsDoNotMatch'));
                return false;
            }
            return { currentPassword, newPassword };
        },
    }).then((result) => {
        if (result.isConfirmed) {
            passwordChange(result.value)
                .then((res) => {
                    console.log('[API] - CHANGE PASSWORD RESPONSE', res.message);
                    popupMessage('toast', tServer(res.message) || t('client.passwordChangedSuccessfully'));
                })
                .catch((err) => {
                    console.error('[API] - CHANGE PASSWORD ERROR', err);
                    const msg = tServer(err.response?.data?.message || err.message);
                    popupMessage('warning', msg);
                });
        }
    });
}

function generateRandomPassword(length = 12) {
    const lower = 'abcdefghijklmnopqrstuvwxyz';
    const upper = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    const digits = '0123456789';
    const special = '!,%,&,@,#,$,^,*,?,_,~';
    const all = lower + upper + digits + special;
    const pick = (s) => s[crypto.getRandomValues(new Uint8Array(1))[0] % s.length];
    const required = [pick(lower), pick(upper), pick(digits), pick(special)];
    const remaining = Array.from(
        crypto.getRandomValues(new Uint8Array(length - required.length)),
        (b) => all[b % all.length]
    );
    const password = [...required, ...remaining];
    for (let i = password.length - 1; i > 0; i--) {
        const j = crypto.getRandomValues(new Uint8Array(1))[0] % (i + 1);
        [password[i], password[j]] = [password[j], password[i]];
    }
    return password.join('');
}

function togglePasswordVisibility(input, btn) {
    const icon = btn.querySelector('i');
    if (input.type === 'password') {
        input.type = 'text';
        icon.classList.replace('uil-eye', 'uil-eye-slash');
    } else {
        input.type = 'password';
        icon.classList.replace('uil-eye-slash', 'uil-eye');
    }
    const label = input.type === 'password' ? t('common.showPassword') : t('common.hidePassword');
    btn.dataset.tippyContent = label;
    btn.setAttribute('aria-label', label);
}

function refreshPage() {
    showDataTable();
    loadDashboardStats();
    popupMessage('toast', t('client.dataRefreshed'));
}

// Resolves to false when the statistics could not be loaded.
function loadDashboardStats() {
    // Show skeleton loading on stat values
    document.querySelectorAll('.stat-value').forEach((el) => {
        el.classList.add('skeleton');
    });

    return getDashboardStats()
        .then((data) => {
            console.log('[API] - DASHBOARD STATS RESPONSE', data);
            document.querySelectorAll('.stat-value').forEach((el) => {
                el.classList.remove('skeleton');
            });
            renderDashboardStats(data);
            return true;
        })
        .catch((err) => {
            console.error('[API] - DASHBOARD STATS ERROR', err);
            document.querySelectorAll('.stat-value').forEach((el) => {
                el.classList.remove('skeleton');
            });
            return false;
        });
}

function renderDashboardStats(data) {
    if (data.isAdmin) {
        elemDisplay(statsUsersSection, true);
        statMemberSince.hidden = true;
        statTotalUsersVal.textContent = data.totalUsers;
        statActiveUsersVal.textContent = data.activeUsers;
        statInactiveUsersVal.textContent = data.inactiveUsers;
        statAdminsVal.textContent = data.adminCount;
        statGuestsVal.textContent = data.guestCount;
        statLatestUserVal.textContent = data.latestUser;
        statTotalRoomsVal.textContent = data.totalRooms;

        // Subscriptions (SaaS mode only)
        const saasEnabled = !!(config && config.SAAS && config.SAAS.enabled);
        elemDisplay(statsSubscriptionsSection, saasEnabled);
        if (saasEnabled) {
            const monthly = data.monthlySubscribers || 0;
            const yearly = data.yearlySubscribers || 0;
            const lifetime = data.lifetimeSubscribers || 0;
            statMonthlySubsVal.textContent = monthly;
            statYearlySubsVal.textContent = yearly;
            statLifetimeSubsVal.textContent = lifetime;
            statTotalSubsVal.textContent = monthly + yearly + lifetime;
        }
        statTotalRoomsLabel.textContent = t('client.totalRooms');
        statTodayVal.textContent = data.todayRooms;
        statTodayLabel.textContent = t('client.today');
        statUpcomingVal.textContent = data.upcomingRooms;
        statUpcomingLabel.textContent = t('client.upcoming');
        statsRoomsSectionTitle.textContent = t('client.rooms');
        statsTypesSectionTitle.textContent = t('client.roomTypes');
        statP2PVal.textContent = data.roomsByType.P2P;
        statSFUVal.textContent = data.roomsByType.SFU;
        statC2CVal.textContent = data.roomsByType.C2C;
        statBROVal.textContent = data.roomsByType.BRO;
        if (statCMEVal) statCMEVal.textContent = data.roomsByType.CME;
        if (statLKVal) statLKVal.textContent = data.roomsByType.LK;
    } else {
        elemDisplay(statsUsersSection, false);
        elemDisplay(statsSubscriptionsSection, false);
        statMemberSince.hidden = false;
        statMemberSinceVal.textContent = data.memberSince
            ? new Date(data.memberSince).toLocaleDateString(getLocale())
            : '-';
        statTotalRoomsVal.textContent = data.myRooms;
        statTotalRoomsLabel.textContent = t('client.myRooms');
        statTodayVal.textContent = data.myTodayRooms;
        statTodayLabel.textContent = t('client.today');
        statUpcomingVal.textContent = data.myUpcomingRooms;
        statUpcomingLabel.textContent = t('client.upcoming');
        statsRoomsSectionTitle.textContent = t('client.myRooms');
        statsTypesSectionTitle.textContent = t('client.myRoomTypes');
        statP2PVal.textContent = data.myRoomsByType.P2P;
        statSFUVal.textContent = data.myRoomsByType.SFU;
        statC2CVal.textContent = data.myRoomsByType.C2C;
        statBROVal.textContent = data.myRoomsByType.BRO;
        if (statCMEVal) statCMEVal.textContent = data.myRoomsByType.CME;
        if (statLKVal) statLKVal.textContent = data.myRoomsByType.LK;
    }
    renderUpcomingReminders(data.upcomingReminders || []);
}

function renderUpcomingReminders(reminders) {
    const section = document.getElementById('upcomingRemindersSection');
    const list = document.getElementById('upcomingRemindersList');
    if (!section || !list) return;
    section.hidden = reminders.length === 0;
    list.replaceChildren();

    reminders.forEach((reminder) => {
        const item = document.createElement('div');
        item.className = 'upcoming-reminder-item';

        const room = document.createElement('div');
        room.className = 'upcoming-reminder-room';
        const roomName = document.createElement('strong');
        roomName.textContent = reminder.tag || reminder.room;
        const roomType = document.createElement('small');
        roomType.textContent = `${reminder.type} · ${reminder.room}`;
        room.append(roomName, roomType);

        const delivery = document.createElement('div');
        delivery.className = 'upcoming-reminder-time';
        delivery.textContent = new Date(reminder.scheduledFor).toLocaleString(getLocale(), {
            dateStyle: 'medium',
            timeStyle: 'short',
        });

        const offset = document.createElement('div');
        offset.className = 'upcoming-reminder-meta';
        offset.textContent = formatReminderOffset(Number(reminder.offsetMinutes));

        const recipients = document.createElement('div');
        recipients.className = 'upcoming-reminder-meta';
        recipients.textContent = t('client.recipientCount', { count: reminder.recipientCount });
        item.append(room, delivery, offset, recipients);
        list.appendChild(item);
    });
}

function openURL(url, blank = false) {
    blank ? window.open(url, '_blank') : (window.location.href = url);
}

function getUUID4() {
    return ([1e7] + -1e3 + -4e3 + -8e3 + -1e11).replace(/[018]/g, (c) =>
        (c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))).toString(16)
    );
}

function animateGeneratedText({ input, trigger, value, alphabet, blockedButton, onComplete }) {
    cancelAnimationFrame(generatedTextAnimationFrames.get(input));

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        input.value = value;
        if (onComplete) onComplete();
        return;
    }

    const duration = 450;
    const startedAt = performance.now();
    const blockedButtonWasDisabled = blockedButton.disabled;
    blockedButton.disabled = true;
    trigger.disabled = true;
    input.classList.add('generated-text-active');
    trigger.classList.add('generated-text-active');

    function revealGeneratedText(timestamp) {
        const progress = Math.min((timestamp - startedAt) / duration, 1);
        const revealedCharacters = Math.floor(value.length * progress);
        input.value = Array.from(value, (character, index) => {
            if (!alphabet.includes(character) || index < revealedCharacters) return character;
            return alphabet[Math.floor(Math.random() * alphabet.length)];
        }).join('');

        if (progress < 1) {
            generatedTextAnimationFrames.set(input, requestAnimationFrame(revealGeneratedText));
            return;
        }

        input.value = value;
        blockedButton.disabled = blockedButtonWasDisabled;
        trigger.disabled = false;
        input.classList.remove('generated-text-active');
        trigger.classList.remove('generated-text-active');
        generatedTextAnimationFrames.delete(input);
        if (onComplete) onComplete();
    }

    generatedTextAnimationFrames.set(input, requestAnimationFrame(revealGeneratedText));
}

// Only to open the room in this browser: the token joins as the signed-in user, so never put this URL in a shared link.
function getOwnJoinURL(data) {
    const roomURL = getRoomURL(data);
    return data.type === 'SFU' && tokens.sfu ? `${roomURL}&token=${tokens.sfu}` : roomURL;
}

function getRoomURL(data, bro = true) {
    let roomURL;
    switch (data.type) {
        case 'P2P':
            roomURL = `${config.MiroTalk.P2P.Join}${data.room}`;
            break;
        case 'SFU':
            // No name param: SFU would skip the prejoin screen (like P2P /join/ shows it)
            roomURL = `${config.MiroTalk.SFU.Join}?room=${data.room}`;
            break;
        case 'C2C':
            roomURL = `${config.MiroTalk.C2C.Room}${data.room}`;
            break;
        case 'BRO':
            roomURL = bro
                ? `${config.MiroTalk.BRO.Broadcast}${data.room}&name=Broadcast-${getRandomInt(99999)}`
                : `${config.MiroTalk.BRO.Viewer}${data.room}%26name=Viewer-${getRandomInt(99999)}`;
            break;
        case 'CME':
            roomURL = `${config.MiroTalk.CME.Room}${data.room}`;
            break;
        case 'LK':
            roomURL = `${config.MiroTalk.LK.Room}${data.room}`;
            break;
        default:
            break;
    }
    return roomURL;
}

function getRowValues(id) {
    const durationEl = document.getElementById(id + '_duration');
    const date = document.getElementById(id + '_date').value;
    const time = document.getElementById(id + '_time').value;
    const meetingDate = new Date(`${date}T${time}:00`);
    const savedSchedule = window.__roomSchedule && window.__roomSchedule[id];
    const timezone =
        savedSchedule && savedSchedule.date === date && savedSchedule.time === time
            ? savedSchedule.timezone
            : Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    return {
        userId: userId,
        type: document.getElementById(id + '_type').value,
        tag: document.getElementById(id + '_tag').value,
        email: document.getElementById(id + '_email').value.toLowerCase(),
        phone: document.getElementById(id + '_phone').value,
        date,
        time,
        timezoneOffset: Number.isNaN(meetingDate.getTime())
            ? new Date().getTimezoneOffset()
            : meetingDate.getTimezoneOffset(),
        timezone,
        duration: durationEl && durationEl.value !== '' ? Number(durationEl.value) : null,
        room: document.getElementById(id + '_room').value,
    };
}

function getFormValues() {
    const roomValue = user.allowedRoomsALL
        ? addRoom.value.trim().replace(/\s+/g, '-')
        : selRoom.value.trim().replace(/\s+/g, '-');
    return {
        userId: userId,
        type: addType.value,
        tag: addTag.value,
        email: addEmail.value.toLowerCase(),
        phone: addPhone.value,
        date: addDate.value,
        time: addTime.value,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
        duration: addDuration && addDuration.value !== '' ? Number(addDuration.value) : null,
        room: roomValue,
    };
}

function currentTimeHHmmRoundedTo5() {
    const d = new Date();
    const minutes = Math.floor(d.getMinutes() / 5) * 5;
    d.setMinutes(minutes, 0, 0);
    const pad = (n) => String(n).padStart(2, '0');
    return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function resetFormValues() {
    addTag.value = '';
    addEmail.value = '';
    addPhone.value = '';
    addDate.value = new Date().toISOString().substring(0, 10);
    addTime.value = currentTimeHHmmRoundedTo5();
    if (addDuration) {
        addDuration.value = String(DEFAULT_DURATION_MIN);
        const dd = document.querySelector('.custom-dropdown[data-dropdown-id="add-duration"]');
        if (dd) {
            const opt = dd.querySelector(`.custom-dropdown-option[data-value="${DEFAULT_DURATION_MIN}"]`);
            if (opt) {
                dd.querySelectorAll('.custom-dropdown-option').forEach((o) => o.classList.remove('selected'));
                opt.classList.add('selected');
                const valEl = dd.querySelector('.custom-dropdown-value');
                if (valEl) valEl.textContent = opt.textContent;
            }
        }
    }
    addRoom.value = getUUID4();
    if (addDate._flatpickr) addDate._flatpickr.setDate(addDate.value, false);
    if (addTime._flatpickr) addTime._flatpickr.setDate(addTime.value, false);
    addRowFields.forEach((input) => setFieldError(input));
    updateRoomLinkPreview();
}

// A message goes away as soon as its field is edited
[...addRowFields, ...addUserFields].forEach((input) => {
    input.addEventListener('input', () => setFieldError(input));
});

// Live update room link preview when the room name changes
addRoom.addEventListener('input', () => updateRoomLinkPreview());

// Service card selection (click + keyboard)
if (addTypeCards) {
    const selectServiceCard = (card) => {
        const cards = addTypeCards.querySelectorAll('.service-card');
        cards.forEach((c) => {
            const isSel = c === card;
            c.classList.toggle('selected', isSel);
            c.setAttribute('aria-checked', isSel ? 'true' : 'false');
            c.setAttribute('tabindex', isSel ? '0' : '-1');
        });
        addType.value = card.dataset.value;
        addFormatSummaryValue.textContent = card.dataset.summary;
        updateRoomLinkPreview();
    };
    addTypeCards.addEventListener('click', (e) => {
        const card = e.target.closest('.service-card');
        if (card) selectServiceCard(card);
    });
    addTypeCards.addEventListener('keydown', (e) => {
        if (!['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
        const cards = [...addTypeCards.querySelectorAll('.service-card')];
        if (!cards.length) return;
        const current = document.activeElement.closest('.service-card');
        let idx = cards.indexOf(current);
        if (idx < 0) idx = cards.findIndex((c) => c.classList.contains('selected'));
        if (e.key === 'Home') idx = 0;
        else if (e.key === 'End') idx = cards.length - 1;
        else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') idx = (idx + 1) % cards.length;
        else idx = (idx - 1 + cards.length) % cards.length;
        e.preventDefault();
        selectServiceCard(cards[idx]);
        cards[idx].focus();
    });
}

// Copy room link from preview
if (addrowLinkPreviewCopy) {
    addrowLinkPreviewCopy.addEventListener('click', async () => {
        const url = addrowLinkPreviewUrl?.textContent?.trim();
        if (!url) return;
        try {
            await navigator.clipboard.writeText(url);
            addrowLinkPreviewCopy.classList.add('copied');
            const icon = addrowLinkPreviewCopy.querySelector('i');
            const prev = icon ? icon.className : '';
            if (icon) icon.className = 'uil uil-check';
            setTimeout(() => {
                addrowLinkPreviewCopy.classList.remove('copied');
                if (icon && prev) icon.className = prev;
            }, 1200);
        } catch (_) {
            /* clipboard not available */
        }
    });
}

function updateRoomLinkPreview() {
    if (!addrowLinkPreview || !addrowLinkPreviewUrl) return;
    const roomValue = (user && user.allowedRoomsALL ? addRoom.value : selRoom.value || addRoom.value) || '';
    const room = roomValue.trim().replace(/\s+/g, '-');
    if (!room || !addType?.value) {
        addrowLinkPreviewUrl.textContent = t('client.roomLinkWillAppearHere');
        addrowLinkPreview.classList.add('empty');
        return;
    }
    try {
        const url = getRoomURL({ type: addType.value, room, email: addEmail.value || '' }, true);
        addrowLinkPreviewUrl.textContent = url || '';
        addrowLinkPreview.classList.toggle('empty', !url);
    } catch (_) {
        addrowLinkPreview.classList.add('empty');
        addrowLinkPreviewUrl.textContent = t('client.roomLinkWillAppearHere');
    }
}
// flatpickr ships English month and weekday names; use the ones of the interface language.
function localizeFlatpickr() {
    const names = (count, options, date) =>
        Array.from({ length: count }, (_, index) =>
            new Intl.DateTimeFormat(getLocale(), { ...options, timeZone: 'UTC' }).format(date(index))
        );
    const weekday = (index) => new Date(Date.UTC(2023, 0, 1 + index)); // 1 January 2023 is a Sunday
    const month = (index) => new Date(Date.UTC(2023, index, 1));
    flatpickr.localize({
        weekdays: {
            shorthand: names(7, { weekday: 'short' }, weekday),
            longhand: names(7, { weekday: 'long' }, weekday),
        },
        months: {
            shorthand: names(12, { month: 'short' }, month),
            longhand: names(12, { month: 'long' }, month),
        },
    });
}
localizeFlatpickr();

function getFlatpickrOnReady() {
    const isDark = document.body.classList.contains('dark');
    return function (selectedDates, dateStr, instance) {
        if (isDark) instance.calendarContainer.classList.add('dark');
    };
}

function initFlatpickr() {
    const onReady = getFlatpickrOnReady();

    flatpickr(addDate, {
        dateFormat: 'Y-m-d',
        defaultDate: new Date().toISOString().substring(0, 10),
        minDate: 'today',
        allowInput: true,
        disableMobile: true,
        onReady,
    });

    flatpickr(addTime, {
        enableTime: true,
        noCalendar: true,
        dateFormat: 'H:i',
        time_24hr: true,
        minuteIncrement: 5,
        defaultDate: currentTimeHHmmRoundedTo5(),
        allowInput: true,
        disableMobile: true,
        onReady,
    });
}

function initRowFlatpickr(rowId) {
    const dateEl = document.getElementById(rowId + '_date');
    const timeEl = document.getElementById(rowId + '_time');
    const onReady = getFlatpickrOnReady();
    if (dateEl && !dateEl._flatpickr) {
        flatpickr(dateEl, {
            dateFormat: 'Y-m-d',
            minDate: 'today',
            allowInput: true,
            disableMobile: true,
            onReady,
        });
    }
    if (timeEl && !timeEl._flatpickr) {
        flatpickr(timeEl, {
            enableTime: true,
            noCalendar: true,
            dateFormat: 'H:i',
            time_24hr: true,
            minuteIncrement: 5,
            allowInput: true,
            disableMobile: true,
            onReady,
        });
    }
}

function initVisibleRowsFlatpickr() {
    const onReady = getFlatpickrOnReady();
    document.querySelectorAll('#myTableBody .flatpickr-date, #myTableBody .flatpickr-time').forEach((el) => {
        if (el._flatpickr || el.readOnly) return;
        if (el.classList.contains('flatpickr-date')) {
            flatpickr(el, { dateFormat: 'Y-m-d', minDate: 'today', allowInput: true, disableMobile: true, onReady });
        } else {
            flatpickr(el, {
                enableTime: true,
                noCalendar: true,
                dateFormat: 'H:i',
                time_24hr: true,
                minuteIncrement: 5,
                allowInput: true,
                disableMobile: true,
                onReady,
            });
        }
    });
}

function updateFlatpickrTheme() {
    const isDark = document.body.classList.contains('dark');
    document.querySelectorAll('.flatpickr-calendar').forEach((cal) => {
        if (isDark) {
            cal.classList.add('dark');
        } else {
            cal.classList.remove('dark');
        }
    });
}

function animateCSS(element, animation, prefix = 'animate__') {
    return new Promise((resolve, reject) => {
        const animationName = `${prefix}${animation}`;
        element.classList.add(`${prefix}animated`, animationName);
        function handleAnimationEnd(event) {
            // Animations of the children bubble up here too
            if (event.target !== element) return;
            event.stopPropagation();
            element.removeEventListener('animationend', handleAnimationEnd);
            element.classList.remove(`${prefix}animated`, animationName);
            resolve(true);
        }
        element.addEventListener('animationend', handleAnimationEnd);
    });
}

function elemDisplay(elem, show) {
    if (!elem) return;
    elem.style.display = show ? 'flex' : 'none';
}

function toggleRoomsList(hasData) {
    const emptyState = document.getElementById('emptyState');
    const filterBar = document.getElementById('filterBar');
    const tableWrapper = document.getElementById('myTable_wrapper');
    elemDisplay(emptyState, !hasData);
    elemDisplay(filterBar, hasData);
    elemDisplay(openAddBtn, hasData);
    if (tableWrapper) tableWrapper.style.display = hasData ? '' : 'none';
}

function getRandomInt(max) {
    return Math.floor(Math.random() * max);
}

function loadToolTip(tt) {
    tt.forEach(({ element, text, position }) => {
        if (element) setTippy(element, text, position);
    });
}

function setTippy(elem, content, placement, options = {}) {
    if (isMobile) return;
    try {
        tippy(elem, {
            content: content,
            placement: placement,
            ...options,
        });
    } catch (err) {
        console.error('setTippy error', err.message);
    }
}

// Debounced dashboard stats refresh
let statsTimeout;
function debouncedLoadStats() {
    clearTimeout(statsTimeout);
    statsTimeout = setTimeout(loadDashboardStats, 500);
}

// Filter chips for rooms table
function roomMatchesFilter(row, filter) {
    if (filter === 'all') return true;
    if (filter === 'booked') return !!getRoomLink(row.id, 'booking');
    if (filter === 'events') return !!getRoomLink(row.id, 'event');
    const today = new Date().toISOString().split('T')[0];
    const date = row.querySelector('.flatpickr-date')?.value || '';
    if (filter === 'today') return date === today;
    if (filter === 'upcoming') return date >= today;
    return date < today;
}

function updateRoomFilterCounts() {
    const rows = dataTable.rows().nodes().toArray();
    document.querySelectorAll('.filter-chip').forEach((chip) => {
        const { filter } = chip.dataset;
        const count = rows.filter((row) => roomMatchesFilter(row, filter)).length;
        chip.querySelector('.filter-count').textContent = `(${count})`;
        // Booked and Events only appear for users who have them.
        if (filter === 'booked' || filter === 'events') {
            chip.hidden = !count && !chip.classList.contains('active');
        }
    });
}

$.fn.dataTable.ext.search.push((settings, data, dataIndex) => {
    if (settings.nTable.id !== 'myTable') return true;
    return roomMatchesFilter(dataTable.row(dataIndex).node(), getActiveFilter());
});

document.querySelectorAll('.filter-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
        document.querySelectorAll('.filter-chip').forEach((c) => c.classList.remove('active'));
        chip.classList.add('active');
        dataTable.draw();
    });
});

// Filter chips for users table
document.querySelectorAll('.users-filter-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
        document.querySelectorAll('.users-filter-chip').forEach((c) => {
            c.classList.toggle('active', c === chip);
            c.setAttribute('aria-pressed', String(c === chip));
        });
        const filter = chip.dataset.filter;
        const today = new Date().toISOString().split('T')[0];

        $.fn.dataTable.ext.search = $.fn.dataTable.ext.search.filter((fn) => !fn._isUserFilter);

        if (filter !== 'all') {
            const now = new Date();
            const d7 = new Date(now);
            d7.setDate(d7.getDate() - 7);
            const d30 = new Date(now);
            d30.setDate(d30.getDate() - 30);
            const filterFn = function (settings, data, dataIndex) {
                if (settings.nTable.id !== 'usersTable') return true;
                const row = usersDataTable.row(dataIndex).node();
                const dateEl = row ? row.querySelector('[data-date]') : null;
                const rowDate = dateEl ? dateEl.dataset.date : '';
                if (!rowDate) return false;
                if (filter === 'today') return rowDate === today;
                const rd = new Date(rowDate);
                if (filter === '7days') return rd >= d7;
                if (filter === '30days') return rd >= d30;
                return true;
            };
            filterFn._isUserFilter = true;
            $.fn.dataTable.ext.search.push(filterFn);
        }
        usersDataTable.draw();
    });
});

// Billing and plan filter select for users table
const usersPlanFilterEl = document.getElementById('usersPlanFilter');
if (usersPlanFilterEl) {
    usersPlanFilterEl.addEventListener('change', () => {
        const filter = usersPlanFilterEl.value;

        $.fn.dataTable.ext.search = $.fn.dataTable.ext.search.filter((fn) => !fn._isUserPlanFilter);

        if (filter !== 'all') {
            const filterFn = function (settings, data, dataIndex) {
                if (settings.nTable.id !== 'usersTable') return true;
                const row = usersDataTable.row(dataIndex).node();
                const planEditor = row ? row.querySelector('[data-user-plan]') : null;
                if (!planEditor) return false;
                if (filter === 'active') return planEditor.dataset.userPlanActive === 'true';
                if (filter === 'no-active') return planEditor.dataset.userPlanActive === 'false';
                if (filter === 'stripe-managed') return planEditor.dataset.stripeManaged === 'true';
                if (filter === 'not-stripe-managed') return planEditor.dataset.stripeManaged === 'false';
                return planEditor.dataset.userPlan === filter;
            };
            filterFn._isUserPlanFilter = true;
            $.fn.dataTable.ext.search.push(filterFn);
        }
        usersDataTable.draw();
    });
}
