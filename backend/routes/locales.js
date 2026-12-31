'use strict';

const fs = require('fs');
const path = require('path');
const express = require('express');
const logs = require('../common/logs');

const log = new logs('Locales');
const router = express.Router();

const localesDir = path.join(__dirname, '../../frontend/locales');
const DEFAULT_LANGUAGE = 'en';

const readLocale = (language) => JSON.parse(fs.readFileSync(path.join(localesDir, `${language}.json`), 'utf8'));

// Keys missing in a translation keep their English text.
function withFallback(fallback, translation = {}) {
    const merged = { ...fallback, ...translation };
    for (const key of Object.keys(fallback)) {
        if (typeof fallback[key] === 'object') merged[key] = withFallback(fallback[key], translation[key]);
    }
    return merged;
}

// The locale as a script: frontend/js/i18n.js needs it to run in order, before the page scripts.
router.get('/:language.js', (req, res, next) => {
    const { language } = req.params;
    if (!/^[a-z]{2}$/.test(language) || !fs.existsSync(path.join(localesDir, `${language}.json`))) return next();
    try {
        const locale = withFallback(readLocale(DEFAULT_LANGUAGE), readLocale(language));
        // "no-cache" revalidates with the ETag, so an update never leaves old texts with new pages.
        res.set('Cache-Control', 'no-cache');
        res.type('js').send(`loadLocale(${JSON.stringify(locale)});`);
    } catch (error) {
        log.error(`Unable to load the locale ${language}`, error);
        next(error);
    }
});

module.exports = router;
module.exports.withFallback = withFallback;
