'use strict';

const apiPath = '/api/v1';
const userEmail = window.localStorage.email;
let userId = window.sessionStorage.userId;
let userToken = window.sessionStorage.userToken;

const headers = userToken ? { 'x-access-token': userToken } : {};

let isOidcMode = false;

// /logout only clears the cookie: without this the tab keeps sending its header token and stays signed in.
function clearStoredSession() {
    window.sessionStorage.removeItem('userToken');
    window.sessionStorage.removeItem('userId');
    delete headers['x-access-token'];
}

// Actions that sign out the other sessions return a new token for this one.
function storeSessionToken(token) {
    if (!token || isOidcMode) return;
    userToken = token;
    window.sessionStorage.userToken = token;
    headers['x-access-token'] = token;
}

function keepSession(response) {
    storeSessionToken(response.data?.token);
    return response.data;
}

// API USER

function userAdminCreate(data) {
    return axios({
        method: 'POST',
        url: `${apiPath}/user/admin-create`,
        headers: headers,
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
    return axios({ method: 'GET', url: `${apiPath}/user/2fa`, headers }).then((response) => response.data);
}

function twoFactorSetup(password) {
    return axios({ method: 'POST', url: `${apiPath}/user/2fa/setup`, headers, data: { password } }).then(
        (response) => response.data
    );
}

function twoFactorEnable(code) {
    return axios({ method: 'POST', url: `${apiPath}/user/2fa/enable`, headers, data: { code } }).then(keepSession);
}

function twoFactorDisable(password, code) {
    return axios({ method: 'POST', url: `${apiPath}/user/2fa/disable`, headers, data: { password, code } }).then(
        (response) => response.data
    );
}

function twoFactorNewBackupCodes(code) {
    return axios({ method: 'POST', url: `${apiPath}/user/2fa/backup-codes`, headers, data: { code } }).then(
        (response) => response.data
    );
}

function twoFactorAdminReset(id) {
    return axios({ method: 'POST', url: `${apiPath}/user/${id}/2fa/reset`, headers }).then((response) => response.data);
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
        headers: headers,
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
        headers: headers,
    }).then((response) => response.data);
}

function userGet(id) {
    return axios({
        method: 'GET',
        url: `${apiPath}/user/${id}`,
        headers: headers,
    }).then((response) => response.data);
}

function userGetMe() {
    return axios({
        method: 'GET',
        url: `${apiPath}/user/me`,
        headers: headers,
    }).then((response) => response.data);
}

function userUpdate(id, data) {
    return axios({
        method: 'PATCH',
        url: `${apiPath}/user/${id}`,
        headers: headers,
        data: data,
    }).then((response) => response.data);
}

function userDelete(id) {
    return axios({
        method: 'DELETE',
        url: `${apiPath}/user/${id}`,
        headers: headers,
    }).then((response) => response.data);
}

function userDeleteRegularUsers() {
    return axios({
        method: 'DELETE',
        url: `${apiPath}/user/regular-users`,
        headers: headers,
    }).then((response) => response.data);
}

function userExport() {
    return axios({
        method: 'GET',
        url: `${apiPath}/user/export`,
        headers: headers,
    }).then((response) => response.data);
}

function userImport(backup, dryRun) {
    return axios({
        method: 'POST',
        url: `${apiPath}/user/import`,
        headers: headers,
        data: { backup, dryRun },
    }).then((response) => response.data);
}

// API ROOM

function roomCreate(data) {
    return axios({
        method: 'POST',
        url: `${apiPath}/room`,
        headers: headers,
        data: data,
    }).then((response) => response.data);
}

function roomFindBy(userId) {
    return axios({
        method: 'GET',
        url: `${apiPath}/room/findBy/${userId}`,
        headers: headers,
    }).then((response) => response.data);
}

function roomDeleteFindBy(userId) {
    return axios({
        method: 'DELETE',
        url: `${apiPath}/room/findBy/${userId}`,
        headers: headers,
    }).then((response) => response.data);
}

function roomGet(id) {
    return axios({
        method: 'GET',
        url: `${apiPath}/room/${id}`,
        headers: headers,
    }).then((response) => response.data);
}

function roomUpdate(id, data) {
    return axios({
        method: 'PATCH',
        url: `${apiPath}/room/${id}`,
        headers: headers,
        data: data,
    }).then((response) => response.data);
}

function roomDelete(id) {
    return axios({
        method: 'DELETE',
        url: `${apiPath}/room/${id}`,
        headers: headers,
    }).then((response) => response.data);
}

function roomDeleteALL() {
    return axios({
        method: 'DELETE',
        url: `${apiPath}/room/deleteALL`,
        headers: headers,
    }).then((response) => response.data);
}

function roomSendInvitation(data) {
    return axios({
        method: 'POST',
        url: `${apiPath}/room/invite`,
        headers: headers,
        data: data,
    }).then((response) => response.data);
}

function roomSetRecurring(id, data) {
    return axios({
        method: 'POST',
        url: `${apiPath}/room/${id}/recurring`,
        headers: headers,
        data: data,
    }).then((response) => response.data);
}

function roomSetReminder(id, data) {
    return axios({
        method: 'POST',
        url: `${apiPath}/room/${id}/reminder`,
        headers: headers,
        data: data,
    }).then((response) => response.data);
}

function roomGetInvitationHistory(id) {
    return axios({
        method: 'GET',
        url: `${apiPath}/room/${id}/invitations`,
        headers: headers,
    }).then((response) => response.data);
}

function roomSetAttendeeStatus(id, data) {
    return axios({
        method: 'PATCH',
        url: `${apiPath}/room/${id}/attendee-status`,
        headers: headers,
        data: data,
    }).then((response) => response.data);
}

// API BOOKING

function bookingGetProfile() {
    return axios({ method: 'GET', url: `${apiPath}/booking/profile`, headers }).then((response) => response.data);
}

function bookingUpdateProfile(data) {
    return axios({ method: 'PATCH', url: `${apiPath}/booking/profile`, headers, data }).then(
        (response) => response.data
    );
}

function bookingList() {
    return axios({ method: 'GET', url: `${apiPath}/booking/manage`, headers }).then((response) => response.data);
}

function bookingDelete(id, reason) {
    return axios({ method: 'DELETE', url: `${apiPath}/booking/manage/${id}`, headers, data: { reason } }).then(
        (response) => response.data
    );
}

function eventTypeList() {
    return axios({ method: 'GET', url: `${apiPath}/booking/event-types`, headers }).then((response) => response.data);
}

function eventTypeCreate(data) {
    return axios({ method: 'POST', url: `${apiPath}/booking/event-types`, headers, data }).then(
        (response) => response.data
    );
}

function eventTypeUpdate(id, data) {
    return axios({ method: 'PATCH', url: `${apiPath}/booking/event-types/${id}`, headers, data }).then(
        (response) => response.data
    );
}

function eventTypeDelete(id) {
    return axios({ method: 'DELETE', url: `${apiPath}/booking/event-types/${id}`, headers }).then(
        (response) => response.data
    );
}

function bookingCalendarList() {
    return axios({ method: 'GET', url: `${apiPath}/booking/calendars`, headers }).then((response) => response.data);
}

function bookingCalendarConnect(provider) {
    return axios({ method: 'POST', url: `${apiPath}/booking/calendars/${provider}/connect`, headers }).then(
        (response) => response.data
    );
}

function bookingCalendarUpdate(provider, data) {
    return axios({ method: 'PATCH', url: `${apiPath}/booking/calendars/${provider}`, headers, data }).then(
        (response) => response.data
    );
}

function bookingCalendarDisconnect(provider) {
    return axios({ method: 'DELETE', url: `${apiPath}/booking/calendars/${provider}`, headers }).then(
        (response) => response.data
    );
}

// API EVENTS

function eventList() {
    return axios({ method: 'GET', url: `${apiPath}/events`, headers }).then((response) => response.data);
}

function eventCreate(data) {
    return axios({ method: 'POST', url: `${apiPath}/events`, headers, data }).then((response) => response.data);
}

function eventUpdate(id, data) {
    return axios({ method: 'PATCH', url: `${apiPath}/events/${id}`, headers, data }).then((response) => response.data);
}

function eventDelete(id) {
    return axios({ method: 'DELETE', url: `${apiPath}/events/${id}`, headers }).then((response) => response.data);
}

// API SMS

function smsSend(data) {
    return axios({
        method: 'POST',
        url: `${apiPath}/sms`,
        headers: headers,
        data: data,
    }).then((response) => response.data);
}

// API USER INVITATION

function userSendInvitation(data) {
    return axios({
        method: 'POST',
        url: `${apiPath}/user/invite`,
        headers: headers,
        data: data,
    }).then((response) => response.data);
}

// API DASHBOARD

function getDashboardStats() {
    return axios({
        method: 'GET',
        url: `${apiPath}/dashboard/stats`,
        headers: headers,
    }).then((response) => response.data);
}

// API CONFIG

function getConfig() {
    return axios({
        method: 'GET',
        url: `/config`,
        headers: headers,
    }).then((response) => response.data);
}

function getAppConfig() {
    return axios({
        method: 'GET',
        url: `/app-config`,
        headers: headers,
    }).then((response) => response.data);
}

// API MiroTalk SFU

function getTokenSFU() {
    return axios({
        method: 'GET',
        url: `${apiPath}/token/SFU`,
        headers: headers,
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
        headers: headers,
        data: data,
    }).then(keepSession);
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
        headers: headers,
        data: { plan: plan },
    }).then((response) => response.data);
}

function stripeChangePlan(plan) {
    return axios({
        method: 'POST',
        url: `${apiPath}/stripe/change-plan`,
        headers: headers,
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
        headers: headers,
    }).then((response) => response.data);
}

function getBilling() {
    return axios({
        method: 'GET',
        url: `${apiPath}/stripe/billing`,
        headers: headers,
    }).then((response) => response.data);
}

function stripeVerifySession(sessionId) {
    return axios({
        method: 'GET',
        url: `${apiPath}/stripe/verify?session_id=${encodeURIComponent(sessionId)}`,
        headers: headers,
    }).then((response) => response.data);
}

function stripeSyncUsers(ids) {
    return axios({
        method: 'POST',
        url: `${apiPath}/stripe/sync-users`,
        headers: headers,
        data: { ids },
    }).then((response) => response.data);
}
