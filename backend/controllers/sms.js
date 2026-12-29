'use strict';

const mongoose = require('mongoose');
const Room = require('../models/room');
const { buildRoomUrl } = require('../lib/calendarLifecycle');
const logs = require('../common/logs');
const utils = require('../common/utils');
const log = new logs('Controllers-sms');

const smsEnabled = process.env.TWILIO_SMS == 'true';
const phoneNumber = process.env.TWILIO_PHONE_NUMBER;
const accountSid = process.env.TWILIO_ACCOUNT_SID;
const authToken = process.env.TWILIO_AUTH_TOKEN;

let client = null;
if (smsEnabled) {
    client = require('twilio')(accountSid, authToken);
}

async function smsSend(req, res) {
    if (!smsEnabled) {
        return res.status(201).json({ message: 'SMS invitation seems disabled by the admin.' });
    }
    try {
        const { roomId, toNumber } = req.body;
        const validPhone = utils.isValidPhoneNumber(toNumber || '');
        if (validPhone !== true) {
            return res.status(400).json({ message: validPhone });
        }
        // The text is built here from a room the caller owns, so the account cannot be used to send arbitrary SMS.
        const room = mongoose.isObjectIdOrHexString(roomId) ? await Room.findById(roomId).lean() : null;
        if (!room) {
            return res.status(404).json({ message: 'Room not found' });
        }
        const { userId, email, username, password } = req.user;
        if (room.userId !== userId && !(await utils.isAdmin(email, username, password))) {
            return res.status(403).json({ message: 'Access denied' });
        }
        const message = `[${room.date}|${room.time}] MiroTalk: ${buildRoomUrl(room)}`;
        client.messages
            .create({
                body: message,
                from: phoneNumber,
                to: toNumber,
            })
            .then((data) => {
                log.debug('SMS Meeting Invitation sent successfully!', data);
                return res.status(200).json(data);
            })
            .catch((error) => {
                const errMsg = `Failed to send SMS Meeting Invitation: ${error.message}`;
                log.error(errMsg);
                return res.status(201).json({ message: errMsg });
            });
    } catch (error) {
        log.error('SmS error', error);
        return res.status(400).json({ message: error.message });
    }
}

module.exports = {
    smsSend,
};
