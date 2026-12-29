'use strict';

const EmailInvitation = require('../models/emailInvitation');

const DAILY_CAP = Number(process.env.EMAIL_INVITATION_DAILY_CAP_PER_USER) || 500;
const BOOKING_SOURCE = 'booking';

// Emails triggered by guests of a public booking page have their own daily cap,
// so strangers cannot use up the invitations of the host.
async function exceedsDailyCap(userId, recipients, { source } = {}) {
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    const sentToday = await EmailInvitation.countDocuments({
        userId,
        createdAt: { $gte: startOfDay },
        source: source || { $ne: BOOKING_SOURCE },
    });
    return { exceeded: sentToday + recipients > DAILY_CAP, sentToday, cap: DAILY_CAP };
}

module.exports = { DAILY_CAP, BOOKING_SOURCE, exceedsDailyCap };
