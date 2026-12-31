'use strict';

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const i18next = require('i18next');

const frontend = path.join(__dirname, '../../frontend');
const localesDir = path.join(frontend, 'locales');

const readLocale = (language) => JSON.parse(fs.readFileSync(path.join(localesDir, `${language}.json`), 'utf8'));

// Runs frontend/js/i18n.js with a stub page and returns its context, whose globals the page scripts rely on.
function loadI18n({ languages = ['en'], saved = null, configLanguage, locale = true } = {}) {
    const storage = new Map(saved ? [['language', saved]] : []);
    const written = [];
    const context = {
        console,
        navigator: { languages, language: languages[0] },
        document: {
            currentScript: { dataset: { defaultLanguage: configLanguage } },
            documentElement: {},
            querySelectorAll: () => [],
            write: (html) => written.push(html),
        },
        localStorage: {
            getItem: (key) => storage.get(key) ?? null,
            setItem: (key, value) => storage.set(key, value),
        },
        i18next: i18next.createInstance(),
    };
    context.window = context;
    vm.createContext(context);
    vm.runInContext(fs.readFileSync(path.join(frontend, 'js/i18n.js'), 'utf8'), context);
    const { lang } = context.document.documentElement;
    if (locale) context.loadLocale(readLocale(lang.split('-')[0]));
    return { context, written, storage };
}

// The functions page scripts call, to spread into the context of a script under test.
function i18nGlobals(options) {
    const { t, tServer, tServerHtml, getLocale } = loadI18n(options).context;
    return { t, tServer, tServerHtml, getLocale };
}

module.exports = { i18nGlobals, loadI18n, localesDir, readLocale };
