'use strict';

const express = require('express');
const auth = require('../middleware/auth');
const validId = require('../middleware/validId');
const { requirePaidSubscription } = require('../middleware/saas');
const { publicBookingLimiter, guestRegistrationLimiter } = require('../middleware/rateLimiter');
const controllers = require('../controllers/events');
const registrations = require('../controllers/eventRegistrations');

const router = express.Router();

router.get('/events', auth, controllers.listEvents);
router.post('/events', auth, requirePaidSubscription, controllers.createEvent);
router.patch('/events/:id', auth, validId, requirePaidSubscription, controllers.updateEvent);
router.delete('/events/:id', auth, validId, requirePaidSubscription, controllers.deleteEvent);
router.get('/events/:id/registrations', auth, validId, registrations.listAttendees);
router.delete('/events/:id/registrations/:registrationId', auth, validId, registrations.removeAttendee);
router.get('/events/public/:slug', publicBookingLimiter, controllers.getPublicEvent);
router.post(
    '/events/public/:slug/register',
    publicBookingLimiter,
    guestRegistrationLimiter,
    registrations.registerForEvent
);
router.get('/events/registration/:token', publicBookingLimiter, registrations.getRegistration);
router.post('/events/registration/:token/cancel', publicBookingLimiter, registrations.cancelOwnRegistration);

module.exports = router;
