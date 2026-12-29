'use strict';

const mongoose = require('mongoose');

// Use after auth/admin, so unauthenticated requests keep getting the authentication response.
const validId = (req, res, next) => {
    if (!mongoose.isObjectIdOrHexString(req.params.id)) {
        return res.status(400).json({ message: 'Invalid id' });
    }
    return next();
};

module.exports = validId;
