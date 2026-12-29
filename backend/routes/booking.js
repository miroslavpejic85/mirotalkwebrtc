'use strict';

const express = require('express');
const auth = require('../middleware/auth');
const validId = require('../middleware/validId');
const { requirePaidSubscription } = require('../middleware/saas');
const { publicBookingLimiter, guestBookingLimiter } = require('../middleware/rateLimiter');
const controllers = require('../controllers/bookings');
const calendars = require('../controllers/calendarSync');

const router = express.Router();

router.get('/booking/profile', auth, controllers.getProfile);
router.patch('/booking/profile', auth, requirePaidSubscription, controllers.updateProfile);
router.get('/booking/event-types', auth, controllers.listEventTypes);
router.post('/booking/event-types', auth, requirePaidSubscription, controllers.createEventType);
router.patch('/booking/event-types/:id', auth, validId, requirePaidSubscription, controllers.updateEventType);
router.delete('/booking/event-types/:id', auth, validId, controllers.deleteEventType);
router.get('/booking/calendars', auth, calendars.listCalendars);
router.post('/booking/calendars/:provider/connect', auth, requirePaidSubscription, calendars.connectCalendar);
router.get('/booking/calendars/:provider/callback', publicBookingLimiter, calendars.calendarCallback);
router.patch('/booking/calendars/:provider', auth, calendars.updateCalendar);
router.delete('/booking/calendars/:provider', auth, calendars.disconnectCalendar);
router.get('/booking/manage', auth, controllers.listBookings);
router.delete('/booking/manage/:id', auth, validId, controllers.deleteManagedBooking);
router.get('/booking/public/:slug', publicBookingLimiter, controllers.getPublicProfile);
router.get('/booking/public/:slug/slots', publicBookingLimiter, controllers.getPublicSlots);
router.post('/booking/public/:slug', publicBookingLimiter, guestBookingLimiter, controllers.createBooking);
router.get('/booking/public/:slug/:type/slots', publicBookingLimiter, controllers.getPublicSlots);
router.post('/booking/public/:slug/:type', publicBookingLimiter, guestBookingLimiter, controllers.createBooking);
router.get('/booking/cancel/:token', publicBookingLimiter, controllers.getCancellation);
router.post('/booking/cancel/:token', publicBookingLimiter, controllers.cancelBooking);
router.get('/booking/reschedule/:token/slots', publicBookingLimiter, controllers.getRescheduleSlots);
router.post('/booking/reschedule/:token', publicBookingLimiter, controllers.rescheduleBooking);

module.exports = router;
