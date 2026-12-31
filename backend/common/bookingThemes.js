'use strict';

// Shared by the booking and event pages. Colours live in frontend/css/booking.css under html[data-theme='<name>'].
const DEFAULT_BOOKING_THEME = 'light';
const BOOKING_THEMES = [DEFAULT_BOOKING_THEME, 'dark', 'auto', 'ocean'];

module.exports = { BOOKING_THEMES, DEFAULT_BOOKING_THEME };
