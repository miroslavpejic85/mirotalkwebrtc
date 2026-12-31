'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const express = require('express');
const { loadI18n, localesDir, readLocale } = require('./helpers/i18n');
const HtmlInjector = require('../backend/middleware/htmlInjector');
const locales = require('../backend/routes/locales');

const LANGUAGES = ['ar', 'de', 'en', 'es', 'fr', 'hi', 'id', 'it', 'ja', 'ko', 'pt', 'ru', 'tr', 'zh'];
const PLURAL_SUFFIX = /_(zero|one|two|few|many|other)$/;

const frontend = path.join(__dirname, '../frontend');
const readFiles = (dir) =>
    fs
        .readdirSync(path.join(frontend, dir))
        .map((file) => [file, fs.readFileSync(path.join(frontend, dir, file), 'utf8')]);

function flatten(section, prefix = '') {
    return Object.entries(section).flatMap(([key, value]) =>
        typeof value === 'object' ? flatten(value, `${prefix}${key}.`) : [[prefix + key, value]]
    );
}

function translationKeys(language) {
    const { server, ...translation } = readLocale(language);
    return { translation: new Map(flatten(translation)), server: new Map(Object.entries(server)) };
}

const english = translationKeys('en');
const baseKeys = (keys) => new Set([...keys].map((key) => key.replace(PLURAL_SUFFIX, '')));
const placeholders = (text) => [...new Set(text.match(/{{\w+}}/g))].sort();
const tags = (text) => (text.match(/<[^>]+>/g) || []).sort();

test('every offered language has a locale file', () => {
    const files = fs.readdirSync(localesDir).map((file) => path.basename(file, '.json'));
    assert.deepEqual(files.sort(), LANGUAGES);
    const { context } = loadI18n();
    const select = { replaceChildren: (...options) => (select.options = options), addEventListener() {} };
    context.Option = class {
        constructor(text, value) {
            Object.assign(this, { text, value });
        }
    };
    context.document.querySelectorAll = (selector) => (selector === '[data-language-select]' ? [select] : []);
    context.initLanguageSelects();
    assert.deepEqual(select.options.map((option) => option.value).sort(), LANGUAGES);
});

for (const language of LANGUAGES.filter((code) => code !== 'en')) {
    test(`the ${language} locale has the keys, values and tags of the English one`, () => {
        const locale = translationKeys(language);
        assert.deepEqual([...locale.server.keys()].sort(), [...english.server.keys()].sort());
        assert.deepEqual(
            [...baseKeys(locale.translation.keys())].sort(),
            [...baseKeys(english.translation.keys())].sort()
        );

        for (const section of ['translation', 'server']) {
            for (const [key, text] of locale[section]) {
                const base = key.replace(PLURAL_SUFFIX, '');
                const source = english[section].get(key) ?? english[section].get(`${base}_other`);
                const spelledOut = /_(zero|one|two)$/.test(key) ? ['{{count}}'] : [];
                const isSpelledOut = (name) => spelledOut.includes(name) && !text.includes(name);
                assert.ok(text.trim(), `${key} is empty`);
                assert.deepEqual(
                    placeholders(text),
                    placeholders(source).filter((name) => !isSpelledOut(name)),
                    `${key}: ${text}`
                );
                assert.deepEqual(tags(text), tags(source), `${key}: ${text}`);
                // Texts are also used inside double-quoted HTML attributes.
                if (!source.includes('"')) assert.ok(!text.includes('"'), `${key} has a double quote: ${text}`);
            }
        }
    });

    test(`the ${language} locale has every plural form of the language`, () => {
        const { translation } = translationKeys(language);
        const categories = new Intl.PluralRules(language).resolvedOptions().pluralCategories;
        const plurals = [...english.translation.keys()].filter((key) => key.endsWith('_other'));
        for (const key of plurals) {
            for (const category of categories) {
                const plural = key.replace(PLURAL_SUFFIX, `_${category}`);
                assert.ok(translation.has(plural), `${plural} is missing`);
            }
        }
    });
}

test('pages and scripts only use existing keys', () => {
    const known = new Set([...english.translation.keys(), ...baseKeys(english.translation.keys())]);
    const injected = Object.entries(new HtmlInjector([], null).getInjectData()).filter(([name]) =>
        name.endsWith('_KEY')
    );
    for (const [name, key] of injected) assert.ok(!key || known.has(key), `${name}: ${key}`);

    for (const [file, html] of readFiles('html')) {
        for (const [, value] of html.matchAll(/data-i18n="([^"]+)"/g)) {
            for (const entry of value.split(';')) {
                const key = entry.replace(/^\[[\w-]+\]/, '');
                if (key.startsWith('{{'))
                    assert.ok(
                        injected.some(([name]) => key === `{{${name}}}`),
                        `${file}: ${key}`
                    );
                else assert.ok(known.has(key), `${file}: ${key}`);
            }
        }
    }
    for (const [file, source] of readFiles('js')) {
        if (file === 'i18n.js') continue;
        for (const [, key] of source.matchAll(/\bt\(\s*'([^']+)'/g)) assert.ok(known.has(key), `${file}: ${key}`);
    }
});

for (const [name, options, expected, dir] of [
    ['the saved choice first', { saved: 'fr', languages: ['de-DE'], configLanguage: 'it' }, 'fr', 'ltr'],
    ['the first supported browser language', { languages: ['nl-NL', 'pt-BR', 'es'] }, 'pt', 'ltr'],
    ['the config language when the browser has none', { languages: ['nl-NL'], configLanguage: 'it' }, 'it', 'ltr'],
    ['English as the last resort', { languages: ['nl-NL'], configLanguage: 'nl' }, 'en', 'ltr'],
    ['a valid language over a broken saved value', { saved: '../x', languages: ['es-MX'] }, 'es', 'ltr'],
    ['right-to-left for Arabic', { languages: ['ar-EG'] }, 'ar', 'rtl'],
    ['Simplified Chinese for every Chinese variant', { languages: ['zh-TW'] }, 'zh', 'ltr'],
]) {
    test(`language detection uses ${name}`, () => {
        const { context, written } = loadI18n({ ...options, locale: false });
        const { lang, dir: direction } = context.document.documentElement;
        assert.equal(lang.split('-')[0], expected);
        assert.equal(direction, dir);
        assert.match(written[0], new RegExp(`^<script defer src="/locales/${expected}\\.js"></script>$`));
    });
}

test('changing the language saves it before the page reloads', () => {
    const { context, storage } = loadI18n();
    const events = [];
    context.Event = class {
        constructor(type) {
            this.type = type;
        }
    };
    context.document.dispatchEvent = ({ type }) => events.push(type);
    context.location = { reload: () => events.push(`reload ${storage.get('language')}`) };
    context.changeLanguage('ar');
    assert.deepEqual(events, ['i18n:beforereload', 'reload ar']);
});

test('dates follow the interface language and keep the region of the browser', () => {
    assert.equal(loadI18n({ languages: ['en-GB'] }).context.getLocale(), 'en-GB');
    assert.equal(loadI18n({ languages: ['en-GB'], saved: 'de' }).context.getLocale(), 'de');
});

test('API messages are translated, including the ones with values', () => {
    const { tServer } = loadI18n({ languages: ['it'] }).context;
    const { server } = readLocale('it');
    assert.equal(tServer('Room not found'), server['Room not found']);
    assert.equal(
        tServer('Too many recipients (max 50 per request)'),
        server['Too many recipients (max {{max}} per request)'].replace('{{max}}', '50')
    );
    assert.equal(tServer('3 invitations queued'), server['{{count}} invitations queued'].replace('{{count}}', '3'));
    assert.equal(tServer('Something the locale does not know'), 'Something the locale does not know');
    assert.equal(tServer(undefined), undefined);
});

test('values are inserted as they are and never evaluated', () => {
    const { t, tServer } = loadI18n().context;
    assert.equal(t('home.fieldRequired', { field: '$t(common.cancel) {{x}}' }), '$t(common.cancel) {{x}} is required.');
    assert.equal(tServer('Unsupported room type: $t(common.cancel)'), 'Unsupported room type: $t(common.cancel)');
});

test('the locale script falls back to English and rejects unknown languages', async (context) => {
    const app = express().use('/locales', locales);
    const server = app.listen(0, '127.0.0.1');
    context.after(() => server.close());
    await new Promise((resolve) => server.once('listening', resolve));
    const get = (file) => fetch(`http://127.0.0.1:${server.address().port}/locales/${file}`);

    const response = await get('de.js');
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type'), /javascript/);
    let loaded;
    new Function('loadLocale', await response.text())((locale) => (loaded = locale));
    assert.equal(loaded.common.cancel, readLocale('de').common.cancel);

    for (const file of ['xx.js', 'EN.js', '..%2Fpackage.js', 'en.txt']) {
        assert.equal((await get(file)).status, 404, file);
    }

    const { withFallback } = locales;
    assert.deepEqual(withFallback({ a: { b: 'B', c: 'C' }, d: 'D' }, { a: { b: 'x' } }), {
        a: { b: 'x', c: 'C' },
        d: 'D',
    });
});
