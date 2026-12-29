'use strict';

const express = require('express');
const auth = require('../middleware/auth');
const admin = require('../middleware/admin');
const demo = require('../middleware/demo');
const api = require('../middleware/api');
const validator = require('../middleware/validator');
const validId = require('../middleware/validId');
const requireStrings = require('../middleware/requireStrings');
const { loginLimiter, registrationLimiter, twoFactorLimiter } = require('../middleware/rateLimiter');

const router = express.Router();
const controllersUsers = require('../controllers/users');
const controllersTwoFactor = require('../controllers/twoFactor');

const USERS_IMPORT_PATH = '/user/import';
const USERS_IMPORT_BODY_LIMIT = '20mb';

//CREATE: /api/v1/user
router.post('/user', registrationLimiter, validator, (req, res) => {
    controllersUsers.userCreate(req, res);
});

//LOGIN: /api/v1/user/login
router.post('/user/login', loginLimiter, validator, (req, res) => {
    controllersUsers.userLogin(req, res);
});

//POST: /api/v1/user/login/2fa (second sign-in step: { challenge, code })
router.post('/user/login/2fa', twoFactorLimiter, controllersTwoFactor.verifyLogin);

//Two-factor sign-in management for the current user (registered before /user/:id)
router.get('/user/2fa', auth, controllersTwoFactor.getStatus);
router.post('/user/2fa/setup', auth, twoFactorLimiter, controllersTwoFactor.setup);
router.post('/user/2fa/enable', auth, twoFactorLimiter, controllersTwoFactor.enable);
router.post('/user/2fa/disable', auth, twoFactorLimiter, controllersTwoFactor.disable);
router.post('/user/2fa/backup-codes', auth, twoFactorLimiter, controllersTwoFactor.regenerateBackupCodes);

//POST: /api/v1/user/isAuth/
router.post('/user/isAuth', api, requireStrings('email', 'username', 'password'), (req, res) => {
    controllersUsers.userIsAuth(req, res);
});

//POST: /api/v1/user/isRoomAllowed/
router.post('/user/isRoomAllowed', api, requireStrings('email', 'username', 'room'), (req, res) => {
    controllersUsers.userIsRoomAllowed(req, res);
});

//POST: /api/v1/user/allowedRooms/
router.post('/user/roomsAllowed', api, requireStrings('email', 'username'), (req, res) => {
    controllersUsers.userRoomsAllowed(req, res);
});

//GET: /api/v1/user/demo-config (public, exposes demo credentials only when demo mode is enabled)
router.get('/user/demo-config', loginLimiter, (req, res) => {
    controllersUsers.userDemoConfig(req, res);
});

//GET: /api/v1/user/confirmation/?token=<token>
router.get('/user/confirmation', (req, res) => {
    controllersUsers.userConfirmation(req, res);
});

//POST: /api/v1/user/confirmation/resend
router.post('/user/confirmation/resend', registrationLimiter, validator, (req, res) => {
    controllersUsers.userResendConfirmation(req, res);
});

//GET: /api/v1/user/me (current authenticated user)
router.get('/user/me', auth, (req, res) => {
    controllersUsers.userGetMe(req, res);
});

//GET: /api/v1/user/all (admin only)
router.get('/user/all', admin, (req, res) => {
    controllersUsers.userGetAll(req, res);
});

//DELETE: /api/v1/user/regular-users (admin only)
router.delete('/user/regular-users', admin, (req, res) => {
    controllersUsers.userDeleteRegularUsers(req, res);
});

//GET: /api/v1/user/export (admin only, users backup)
router.get('/user/export', admin, (req, res) => {
    controllersUsers.userExport(req, res);
});

//POST: /api/v1/user/import (admin only, restore users backup; body parsed only after admin auth)
router.post(USERS_IMPORT_PATH, admin, express.json({ limit: USERS_IMPORT_BODY_LIMIT }), (req, res) => {
    controllersUsers.userImport(req, res);
});

//POST: /api/v1/user/:id/2fa/reset (admin only, recovery when a user lost their authenticator)
router.post('/user/:id/2fa/reset', admin, validId, controllersTwoFactor.adminReset);

//GET: /api/v1/user/id
router.get('/user/:id', auth, validId, (req, res) => {
    controllersUsers.userGet(req, res);
});

//UPDATE: /api/v1/user/id
router.patch('/user/:id', auth, demo, validId, validator, (req, res) => {
    controllersUsers.userUpdate(req, res);
});

//DELETE: /api/v1/user/id
router.delete('/user/:id', auth, demo, validId, (req, res) => {
    controllersUsers.userDelete(req, res);
});

//CREATE: /api/v1/user/admin-create (admin only, skip email verification)
router.post('/user/admin-create', admin, validator, (req, res) => {
    controllersUsers.userAdminCreate(req, res);
});

//POST: /api/v1/user/invite (admin only)
router.post('/user/invite', admin, (req, res) => {
    controllersUsers.sendInvitation(req, res);
});

module.exports = router;
module.exports.USERS_IMPORT_PATH = USERS_IMPORT_PATH;
