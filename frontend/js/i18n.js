'use strict';

// Interface translations (https://www.i18next.com), stored in frontend/locales/<language>.json.
//
// This file must stay a blocking <head> script, placed right after the deferred i18next one: it sets the
// language and direction before the first paint, then queues the locale as a deferred script. Deferred scripts
// run in document order, so t() is ready before every page script that follows.
//
// HTML: data-i18n="key", or data-i18n="[placeholder]key;[aria-label]key;key" for attributes.
// JS:   t('key', { name }) and tServer(message) for messages sent by the API.

const LANGUAGE_STORAGE_KEY = 'language';
const DEFAULT_LANGUAGE = 'en';
const LANGUAGES = {
    en: 'English',
    es: 'Español',
    fr: 'Français',
    de: 'Deutsch',
    it: 'Italiano',
    pt: 'Português',
    ar: 'العربية',
    hi: 'हिन्दी',
    zh: '简体中文',
    ru: 'Русский',
    ja: '日本語',
    id: 'Bahasa Indonesia',
    tr: 'Türkçe',
    ko: '한국어',
};
const RTL_LANGUAGES = ['ar'];
const HTML_LANGUAGE_TAGS = { zh: 'zh-Hans' };

// Maps a browser or config language such as "pt-BR" to a supported one, or null.
function matchLanguage(language) {
    const base = String(language || '')
        .toLowerCase()
        .split(/[-_]/)[0];
    return Object.hasOwn(LANGUAGES, base) ? base : null;
}

// Storage can be blocked, for example in a third-party iframe.
function getSavedLanguage() {
    try {
        return matchLanguage(window.localStorage.getItem(LANGUAGE_STORAGE_KEY));
    } catch {
        return null;
    }
}

// The user's choice, then the browser preferences, then the Language of backend/config.js.
function detectLanguage(configLanguage) {
    const browserLanguages = navigator.languages?.length ? navigator.languages : [navigator.language];
    return (
        getSavedLanguage() ||
        browserLanguages.map(matchLanguage).find(Boolean) ||
        matchLanguage(configLanguage) ||
        DEFAULT_LANGUAGE
    );
}

const currentLanguage = detectLanguage(document.currentScript?.dataset.defaultLanguage);

// Locale for dates and numbers: keeps the user's region (such as en-GB) when it matches the interface language.
function getLocale() {
    const regional = (navigator.languages || []).find((language) => matchLanguage(language) === currentLanguage);
    return regional || HTML_LANGUAGE_TAGS[currentLanguage] || currentLanguage;
}

function t(key, options) {
    if (!window.i18next?.isInitialized) return options?.defaultValue ?? key;
    return window.i18next.t(key, options);
}

let serverMessagePatterns = null;

// Messages with values, such as "Too many recipients (max {{max}})", are matched back to their template.
function getServerMessagePatterns() {
    serverMessagePatterns ??= Object.keys(window.i18next.getResourceBundle(currentLanguage, 'server') || {})
        .filter((template) => template.includes('{{'))
        .map((template) => ({
            template,
            names: [...template.matchAll(/{{(\w+)}}/g)].map((match) => match[1]),
            pattern: new RegExp(
                `^${template
                    .split(/{{\w+}}/)
                    .map((text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
                    .join('([\\s\\S]+?)')}$`
            ),
        }));
    return serverMessagePatterns;
}

// The API answers in English: its messages are the keys of the "server" section. Unknown ones are shown as they are.
function tServer(message) {
    if (typeof message !== 'string' || !message || !window.i18next?.isInitialized) return message;
    const options = { ns: 'server', keySeparator: false, nsSeparator: false };
    if (window.i18next.exists(message, options)) return window.i18next.t(message, options);
    for (const { template, names, pattern } of getServerMessagePatterns()) {
        const match = message.match(pattern);
        if (!match) continue;
        const values = Object.fromEntries(names.map((name, index) => [name, match[index + 1]]));
        // "replace" keeps a captured {{count}} a plain value instead of a plural selector.
        return window.i18next.t(template, { ...options, replace: values });
    }
    return message;
}

// Translates the paragraphs, titles and links of an HTML message composed by the server.
function tServerHtml(html) {
    const template = document.createElement('template');
    template.innerHTML = html;
    template.content.querySelectorAll('h3, p, a').forEach((element) => {
        element.innerHTML = tServer(element.innerHTML.trim());
    });
    return template.innerHTML;
}

// Fills an element with text where <0>…</0> and <0/> stand for its child elements, so a translation can reorder
// them. The original elements are moved, not recreated: they keep their listeners, ids and attributes.
function setRichText(element, text, children = [...element.children]) {
    const content = document.createDocumentFragment();
    for (const [, emptyIndex, index, inner, plain] of text.matchAll(/<(\d+)\/>|<(\d+)>([\s\S]*?)<\/\2>|([^<]+|<)/g)) {
        const child = children[emptyIndex ?? index];
        if (child && inner !== undefined) setTranslatedText(child, inner);
        content.append(child || plain || inner || '');
    }
    element.replaceChildren(content);
}

// Replaces only the text of an element, so its icon or nested controls stay in place.
function setTranslatedText(element, text) {
    if (/<\d+\/?>/.test(text)) return setRichText(element, text);
    const textNode = [...element.childNodes].find((node) => node.nodeType === 3 && node.data.trim());
    if (!textNode) return element.append(text);
    const [, before, after] = textNode.data.match(/^(\s*)[\s\S]*?(\s*)$/);
    textNode.data = `${before}${text}${after}`;
}

function translateElement(element) {
    // Values set by the server: data-i18n-app-name="…" is available as {{appName}}.
    const values = {};
    for (const [name, value] of Object.entries(element.dataset)) {
        if (/^i18n[A-Z]/.test(name)) values[name[4].toLowerCase() + name.slice(5)] = value;
    }
    for (const entry of element.dataset.i18n.split(';')) {
        const [, attribute, key] = entry.match(/^(?:\[([\w-]+)\])?(.*)$/);
        if (!key) continue;
        if (attribute) element.setAttribute(attribute, t(key, values));
        else setTranslatedText(element, t(key, values));
    }
}

function translatePage(root = document) {
    root.querySelectorAll('[data-i18n]').forEach(translateElement);
    root.querySelectorAll('template').forEach((template) => translatePage(template.content));
}

function initLanguageSelects() {
    document.querySelectorAll('[data-language-select]').forEach((select) => {
        select.replaceChildren(
            ...Object.entries(LANGUAGES).map(([language, name]) => {
                const option = new Option(name, language, false, language === currentLanguage);
                option.lang = HTML_LANGUAGE_TAGS[language] || language;
                return option;
            })
        );
        select.addEventListener('change', () => changeLanguage(select.value));
    });
}

// Pages render most of their content from JS, so they are loaded again in the new language.
function changeLanguage(language) {
    try {
        window.localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
    } catch (error) {
        console.warn('Unable to save the language', error);
    }
    document.dispatchEvent(new Event('i18n:beforereload'));
    window.location.reload();
}

// Called by /locales/<language>.js, see backend/routes/locales.js
function loadLocale({ server, ...translation }) {
    window.i18next.init({
        lng: currentLanguage,
        fallbackLng: DEFAULT_LANGUAGE,
        resources: { [currentLanguage]: { translation, server } },
        initAsync: false,
        showSupportNotice: false,
        // Values are escaped where HTML is built, like everywhere else in the app.
        interpolation: { escapeValue: false },
    });
    translatePage();
    initLanguageSelects();
}

document.documentElement.lang = HTML_LANGUAGE_TAGS[currentLanguage] || currentLanguage;
document.documentElement.dir = RTL_LANGUAGES.includes(currentLanguage) ? 'rtl' : 'ltr';

// Parser-inserted on purpose: a script added with appendChild would not keep its place among the deferred ones.
document.write(`<script defer src="/locales/${currentLanguage}.js"></script>`);
