'use strict';

const EmailInvitation = require('../models/emailInvitation');

const DAILY_CAP = Number(process.env.EMAIL_INVITATION_DAILY_CAP_PER_USER) || 500;
const BOOKING_SOURCE = 'booking';
const EVENT_SOURCE = 'event';

// Emails triggered by guests of a public booking or event page have their own daily cap,
// so strangers cannot use up the invitations of the host.
async function exceedsDailyCap(userId, recipients, { source, kind } = {}) {
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    const sentToday = await EmailInvitation.countDocuments({
        userId,
        createdAt: { $gte: startOfDay },
        source: source || { $nin: [BOOKING_SOURCE, EVENT_SOURCE] },
        ...(kind && { kind }),
    });
    return { exceeded: sentToday + recipients > DAILY_CAP, sentToday, cap: DAILY_CAP };
}

module.exports = { DAILY_CAP, BOOKING_SOURCE, EVENT_SOURCE, exceedsDailyCap };
