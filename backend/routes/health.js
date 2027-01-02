'use strict';

const express = require('express');
const mongoose = require('mongoose');
const router = express.Router();

//GET: /health
router.get('/', (req, res) => {
    const healthy = mongoose.connection.readyState === mongoose.ConnectionStates.connected;
    res.set('Cache-Control', 'no-store')
        .status(healthy ? 200 : 503)
        .json({ status: healthy ? 'ok' : 'unavailable' });
});

module.exports = router;
