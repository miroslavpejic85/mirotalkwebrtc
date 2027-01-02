'use strict';

const axios = require('axios');

const User = require('../models/users');
const config = require('../config');
const { createSfuPass } = require('../common/sfuPass');
const logs = require('../common/logs');

const log = new logs('Controllers-token');

const JWT_EXP = process.env.JWT_EXP;
const MIROTALK_SFU_API_KEY_SECRET = process.env.MIROTALK_SFU_API_KEY_SECRET;

const HEADERS = {
    SFU: { authorization: MIROTALK_SFU_API_KEY_SECRET || '' },
};

const tokenEndpoint = '/api/v1/token';

async function tokenSFU(req, res) {
    try {
        // Always the signed-in user: the token in the legacy URL is ignored.
        const user = await User.findById(req.user.userId).select('email sessionVersion');
        if (!user) return res.status(403).json({ message: 'Access denied' });

        // Call MiroTalk SFU endpoint for token
        const SFUHome = config.MiroTalk.SFU.Home;

        const SFUTokenData = {
            username: user.email,
            // SFU checks it with /user/isAuth, so it must use the accounts of this app (HOST_USERS_FROM_DB=true).
            password: createSfuPass(user),
            presenter: true,
            expire: JWT_EXP,
        };

        const response = await axios.post(`${SFUHome}${tokenEndpoint}`, SFUTokenData, {
            headers: HEADERS.SFU,
        });

        res.status(200).json(response.data.token);
    } catch (error) {
        log.error('Token SFU error', error.message);
        res.status(400).json({ message: error.message });
    }
}

module.exports = {
    tokenSFU,
};
