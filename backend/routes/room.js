'use strict';

const express = require('express');
const api = require('../middleware/api');
const auth = require('../middleware/auth');
const admin = require('../middleware/admin');
const validator = require('../middleware/validator');
const validId = require('../middleware/validId');
const requireStrings = require('../middleware/requireStrings');
const { requireSubscription } = require('../middleware/saas');
const { roomInvitationLimiter, roomUpdateLimiter } = require('../middleware/rateLimiter');
const router = express.Router();
const controllersRooms = require('../controllers/rooms');
const controllersInvitations = require('../controllers/invitations');

//CREATE: /api/v1/room
router.post('/room', auth, requireSubscription, validator, (req, res) => {
    controllersRooms.roomCreate(req, res);
});

//EXISTS: /api/v1/room/exists
router.post('/room/exists', api, requireStrings('room'), (req, res) => {
    controllersRooms.roomExists(req, res);
});

//INVITE: /api/v1/room/invite (server-side email invitations; gated by EMAIL_INVITATION_SERVER_SIDE)
router.post('/room/invite', auth, requireSubscription, roomInvitationLimiter, (req, res) => {
    controllersInvitations.sendRoomInvitation(req, res);
});

//RECURRING: /api/v1/room/:id/recurring (enable/disable weekly recurring invitations)
router.post('/room/:id/recurring', auth, validId, requireSubscription, roomInvitationLimiter, (req, res) => {
    controllersInvitations.setRoomRecurring(req, res);
});

// REMINDER: /api/v1/room/:id/reminder (schedule/cancel a one-shot email reminder)
router.post('/room/:id/reminder', auth, validId, requireSubscription, roomInvitationLimiter, (req, res) => {
    controllersInvitations.setRoomReminder(req, res);
});

// HISTORY: /api/v1/room/:id/invitations (attendee summary and invitation delivery history)
router.get('/room/:id/invitations', auth, validId, (req, res) => {
    controllersInvitations.getRoomInvitationHistory(req, res);
});

// ATTENDEE STATUS: /api/v1/room/:id/attendee-status (organizer-maintained RSVP state)
router.patch('/room/:id/attendee-status', auth, validId, requireSubscription, (req, res) => {
    controllersInvitations.setRoomAttendeeStatus(req, res);
});

//GET: /api/v1/room/findBy/userId
router.get('/room/findBy/:userId', auth, (req, res) => {
    controllersRooms.roomFindBy(req, res);
});

//DELETE: /api/v1/findBy/userId
router.delete('/room/findBy/:userId', auth, (req, res) => {
    controllersRooms.roomDeleteFindBy(req, res);
});

//GET: /api/v1/room/id
router.get('/room/:id', auth, validId, (req, res) => {
    controllersRooms.roomGet(req, res);
});

//UPDATE: /api/v1/room/id
router.patch('/room/:id', auth, validId, requireSubscription, roomUpdateLimiter, validator, (req, res) => {
    controllersRooms.roomUpdate(req, res);
});

//DELETE: /api/v1/room/id
router.delete('/room/:id', auth, validId, requireSubscription, (req, res) => {
    controllersRooms.roomDelete(req, res);
});

//DELETE: /api/v1/room/deleteALL
router.delete('/room/deleteAll', admin, (req, res) => {
    controllersRooms.roomDeleteALL(req, res);
});

module.exports = router;
