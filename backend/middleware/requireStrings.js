'use strict';

const logs = require('../common/logs');
const log = new logs('RequireStrings');

// JSON bodies can carry objects such as { "$ne": null }, which MongoDB would run as query operators.
const requireStrings =
    (...fields) =>
    (req, res, next) => {
        // Express leaves req.body undefined when the request has no body.
        req.body ??= {};
        const invalid = fields.find((field) => req.body[field] != null && typeof req.body[field] !== 'string');
        if (invalid) {
            log.debug('Field must be a string', { url: req.path, field: invalid });
            return res.status(400).json({ message: `The ${invalid} field must be a string` });
        }
        return next();
    };

module.exports = requireStrings;
