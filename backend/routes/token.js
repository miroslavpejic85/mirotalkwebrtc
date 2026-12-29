'use strict';

const express = require('express');
const auth = require('../middleware/auth');
const validator = require('../middleware/validator');
const { requireSubscription } = require('../middleware/saas');
const router = express.Router();
const controllersToken = require('../controllers/token');

//GET: /api/v1/token/SFU (the /:token form is kept for older clients)
router.get(['/token/SFU', '/token/SFU/:token'], auth, requireSubscription, validator, (req, res) => {
    controllersToken.tokenSFU(req, res);
});

module.exports = router;
