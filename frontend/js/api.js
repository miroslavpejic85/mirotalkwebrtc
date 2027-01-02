'use strict';

const apiPath = '/api/v1';
const userEmail = window.localStorage.email;
let userId = window.sessionStorage.userId;

let isOidcMode = false;

// The session is an HttpOnly cookie that scripts cannot read: drop the token older versions kept here.
window.sessionStorage.removeItem('userToken');

// Inside an iframe the server must also set a cookie that works on other sites (see ALLOWED_EMBED_ORIGINS).
if (window.self !== window.top) axios.defaults.headers.common['X-Embedded'] = '1';

function clearStoredSession() {
    window.sessionStorage.removeItem('userId');
}

// API USER

function userAdminCreate(data) {
    return axios({
        method: 'POST',
        url: `${apiPath}/user/admin-create`,
        data: data,
    }).then((response) => response.data);
}

function userSignup(data) {
    return axios({
        method: 'POST',
        url: `${apiPath}/user`,
        data: data,
    }).then((response) => response.data);
}

function userLogin(data) {
    return axios({
        method: 'POST',
        url: `${apiPath}/user/login`,
        data: data,
    }).then((response) => response.data);
}

// API TWO-FACTOR SIGN-IN

function userLoginTwoFactor(data) {
    return axios({ method: 'POST', url: `${apiPath}/user/login/2fa`, data }).then((response) => response.data);
}

function twoFactorStatus() {
    return axios({ method: 'GET', url: `${apiPath}/user/2fa` }).then((response) => response.data);
}

function twoFactorSetup(password) {
    return axios({ method: 'POST', url: `${apiPath}/user/2fa/setup`, data: { password } }).then(
        (response) => response.data
    );
}

function twoFactorEnable(code) {
    return axios({ method: 'POST', url: `${apiPath}/user/2fa/enable`, data: { code } }).then(
        (response) => response.data
    );
}

function twoFactorDisable(password, code) {
    return axios({ method: 'POST', url: `${apiPath}/user/2fa/disable`, data: { password, code } }).then(
        (response) => response.data
    );
}

function twoFactorNewBackupCodes(code) {
    return axios({ method: 'POST', url: `${apiPath}/user/2fa/backup-codes`, data: { code } }).then(
        (response) => response.data
    );
}

function twoFactorAdminReset(id) {
    return axios({ method: 'POST', url: `${apiPath}/user/${id}/2fa/reset` }).then((response) => response.data);
}

function userDemoConfig() {
    return axios({
        method: 'GET',
        url: `${apiPath}/user/demo-config`,
    }).then((response) => response.data);
}

function userConfirmation(token) {
    return axios({
        method: 'GET',
        url: `${apiPath}/user/confirmation${token}`,
    }).then((response) => response.data);
}

function userResendConfirmation(data) {
    return axios({
        method: 'POST',
        url: `${apiPath}/user/confirmation/resend`,
        data: data,
    }).then((response) => response.data);
}

function userGetAll() {
    return axios({
        method: 'GET',
        url: `${apiPath}/user/all`,
    }).then((response) => response.data);
}

function userGet(id) {
    return axios({
        method: 'GET',
        url: `${apiPath}/user/${id}`,
    }).then((response) => response.data);
}

function userGetMe() {
    return axios({
        method: 'GET',
        url: `${apiPath}/user/me`,
    }).then((response) => response.data);
}

function userUpdate(id, data) {
    return axios({
        method: 'PATCH',
        url: `${apiPath}/user/${id}`,
        data: data,
    }).then((response) => response.data);
}

function userDelete(id) {
    return axios({
        method: 'DELETE',
        url: `${apiPath}/user/${id}`,
    }).then((response) => response.data);
}

function userDeleteRegularUsers() {
    return axios({
        method: 'DELETE',
        url: `${apiPath}/user/regular-users`,
    }).then((response) => response.data);
}

function userExport() {
    return axios({
        method: 'GET',
        url: `${apiPath}/user/export`,
    }).then((response) => response.data);
}

function userImport(backup, dryRun) {
    return axios({
        method: 'POST',
        url: `${apiPath}/user/import`,
        data: { backup, dryRun },
    }).then((response) => response.data);
}

// API ROOM

function roomCreate(data) {
    return axios({
        method: 'POST',
        url: `${apiPath}/room`,
        data: data,
    }).then((response) => response.data);
}

function roomFindBy(userId) {
    return axios({
        method: 'GET',
        url: `${apiPath}/room/findBy/${userId}`,
    }).then((response) => response.data);
}

function roomDeleteFindBy(userId) {
    return axios({
        method: 'DELETE',
        url: `${apiPath}/room/findBy/${userId}`,
    }).then((response) => response.data);
}

function roomGet(id) {
    return axios({
        method: 'GET',
        url: `${apiPath}/room/${id}`,
    }).then((response) => response.data);
}

function roomUpdate(id, data) {
    return axios({
        method: 'PATCH',
        url: `${apiPath}/room/${id}`,
        data: data,
    }).then((response) => response.data);
}

function roomDelete(id) {
    return axios({
        method: 'DELETE',
        url: `${apiPath}/room/${id}`,
    }).then((response) => response.data);
}

function roomSendInvitation(data) {
    return axios({
        method: 'POST',
        url: `${apiPath}/room/invite`,
        data: data,
    }).then((response) => response.data);
}

function roomSetRecurring(id, data) {
    return axios({
        method: 'POST',
        url: `${apiPath}/room/${id}/recurring`,
        data: data,
    }).then((response) => response.data);
}

function roomSetReminder(id, data) {
    return axios({
        method: 'POST',
        url: `${apiPath}/room/${id}/reminder`,
        data: data,
    }).then((response) => response.data);
}

function roomGetInvitationHistory(id) {
    return axios({
        method: 'GET',
        url: `${apiPath}/room/${id}/invitations`,
    }).then((response) => response.data);
}

function roomSetAttendeeStatus(id, data) {
    return axios({
        method: 'PATCH',
        url: `${apiPath}/room/${id}/attendee-status`,
        data: data,
    }).then((response) => response.data);
}

// API BOOKING

function bookingGetProfile() {
    return axios({ method: 'GET', url: `${apiPath}/booking/profile` }).then((response) => response.data);
}

function bookingUpdateProfile(data) {
    return axios({ method: 'PATCH', url: `${apiPath}/booking/profile`, data }).then((response) => response.data);
}

function bookingList() {
    return axios({ method: 'GET', url: `${apiPath}/booking/manage` }).then((response) => response.data);
}

function bookingDelete(id, reason) {
    return axios({ method: 'DELETE', url: `${apiPath}/booking/manage/${id}`, data: { reason } }).then(
        (response) => response.data
    );
}

function eventTypeList() {
    return axios({ method: 'GET', url: `${apiPath}/booking/event-types` }).then((response) => response.data);
}

function eventTypeCreate(data) {
    return axios({ method: 'POST', url: `${apiPath}/booking/event-types`, data }).then((response) => response.data);
}

function eventTypeUpdate(id, data) {
    return axios({ method: 'PATCH', url: `${apiPath}/booking/event-types/${id}`, data }).then(
        (response) => response.data
    );
}

function eventTypeDelete(id) {
    return axios({ method: 'DELETE', url: `${apiPath}/booking/event-types/${id}` }).then((response) => response.data);
}

function bookingCalendarList() {
    return axios({ method: 'GET', url: `${apiPath}/booking/calendars` }).then((response) => response.data);
}

function bookingCalendarConnect(provider) {
    return axios({ method: 'POST', url: `${apiPath}/booking/calendars/${provider}/connect` }).then(
        (response) => response.data
    );
}

function bookingCalendarUpdate(provider, data) {
    return axios({ method: 'PATCH', url: `${apiPath}/booking/calendars/${provider}`, data }).then(
        (response) => response.data
    );
}

function bookingCalendarDisconnect(provider) {
    return axios({ method: 'DELETE', url: `${apiPath}/booking/calendars/${provider}` }).then(
        (response) => response.data
    );
}

// API EVENTS

function webhookList() {
    return axios({ method: 'GET', url: `${apiPath}/webhooks` }).then((response) => response.data);
}

function webhookCreate(data) {
    return axios({ method: 'POST', url: `${apiPath}/webhooks`, data }).then((response) => response.data);
}

function webhookUpdate(id, data) {
    return axios({ method: 'PATCH', url: `${apiPath}/webhooks/${id}`, data }).then((response) => response.data);
}

function webhookDelete(id) {
    return axios({ method: 'DELETE', url: `${apiPath}/webhooks/${id}` }).then((response) => response.data);
}

function webhookSecret(id) {
    return axios({ method: 'GET', url: `${apiPath}/webhooks/${id}/secret` }).then((response) => response.data);
}

function webhookTest(id) {
    return axios({ method: 'POST', url: `${apiPath}/webhooks/${id}/test` }).then((response) => response.data);
}

function eventList() {
    return axios({ method: 'GET', url: `${apiPath}/events` }).then((response) => response.data);
}

function eventCreate(data) {
    return axios({ method: 'POST', url: `${apiPath}/events`, data }).then((response) => response.data);
}

function eventUpdate(id, data) {
    return axios({ method: 'PATCH', url: `${apiPath}/events/${id}`, data }).then((response) => response.data);
}

function eventAttendees(id) {
    return axios({ method: 'GET', url: `${apiPath}/events/${id}/registrations` }).then((response) => response.data);
}

function eventAttendeeRemove(id, registrationId) {
    return axios({ method: 'DELETE', url: `${apiPath}/events/${id}/registrations/${registrationId}` }).then(
        (response) => response.data
    );
}

function eventDelete(id) {
    return axios({ method: 'DELETE', url: `${apiPath}/events/${id}` }).then((response) => response.data);
}

// API SMS

function smsSend(data) {
    return axios({
        method: 'POST',
        url: `${apiPath}/sms`,
        data: data,
    }).then((response) => response.data);
}

// API USER INVITATION

function userSendInvitation(data) {
    return axios({
        method: 'POST',
        url: `${apiPath}/user/invite`,
        data: data,
    }).then((response) => response.data);
}

// API DASHBOARD

function getDashboardStats() {
    return axios({
        method: 'GET',
        url: `${apiPath}/dashboard/stats`,
    }).then((response) => response.data);
}

// API CONFIG

function getConfig() {
    return axios({
        method: 'GET',
        url: `/config`,
    }).then((response) => response.data);
}

function getAppConfig() {
    return axios({
        method: 'GET',
        url: `/app-config`,
    }).then((response) => response.data);
}

// API MiroTalk SFU

function getTokenSFU() {
    return axios({
        method: 'GET',
        url: `${apiPath}/token/SFU`,
    }).then((response) => response.data);
}

// API RESET PASSWORD

function passwordResetRequest(email) {
    return axios({
        method: 'POST',
        url: `${apiPath}/password/reset/request`,
        data: { email },
    }).then((response) => response.data);
}

function passwordResetVerify(token) {
    return axios({
        method: 'GET',
        url: `${apiPath}/password/reset/verify/${token}`,
    }).then((response) => response.data);
}

function passwordResetConfirm(data) {
    return axios({
        method: 'POST',
        url: `${apiPath}/password/reset/confirm`,
        data: data,
    }).then((response) => response.data);
}

function passwordChange(data) {
    return axios({
        method: 'POST',
        url: `${apiPath}/password/change`,
        data: data,
    }).then((response) => response.data);
}

// API OIDC

function getOidcStatus() {
    return axios({
        method: 'GET',
        url: `/oidc/status`,
    }).then((response) => response.data);
}

// API STRIPE / BILLING

function stripeCheckout(plan) {
    return axios({
        method: 'POST',
        url: `${apiPath}/stripe/checkout`,
        data: { plan: plan },
    }).then((response) => response.data);
}

function stripeChangePlan(plan) {
    return axios({
        method: 'POST',
        url: `${apiPath}/stripe/change-plan`,
        data: { plan: plan },
    }).then((response) => response.data);
}

function getStripePlans() {
    return axios({
        method: 'GET',
        url: `${apiPath}/stripe/plans`,
    }).then((response) => response.data);
}

function stripePortal() {
    return axios({
        method: 'POST',
        url: `${apiPath}/stripe/portal`,
    }).then((response) => response.data);
}

function getBilling() {
    return axios({
        method: 'GET',
        url: `${apiPath}/stripe/billing`,
    }).then((response) => response.data);
}

function stripeVerifySession(sessionId) {
    return axios({
        method: 'GET',
        url: `${apiPath}/stripe/verify?session_id=${encodeURIComponent(sessionId)}`,
    }).then((response) => response.data);
}

function stripeSyncUsers(ids) {
    return axios({
        method: 'POST',
        url: `${apiPath}/stripe/sync-users`,
        data: { ids },
    }).then((response) => response.data);
}
