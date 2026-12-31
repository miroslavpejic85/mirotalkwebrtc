# MiroTalk WEB - Translations

The interface is translated with [i18next](https://www.i18next.com) into English (default), Spanish, French, German, Italian, Portuguese, Arabic (right-to-left), Hindi, Simplified Chinese, Russian, Japanese, Indonesian, Turkish and Korean.

### Which language is shown

1. The language picked in the selector (page header, or **Settings > Language** in the dashboard), saved in the browser.
2. The first supported language of the browser preferences.
3. `Language` in `backend/config.js`.
4. English.

Emails and the messages of the API are sent in English. The interface translates the API messages it shows.

### Change a text

Texts are in `frontend/locales/<language>.json`, grouped by page. Edit the value, never the key, and keep `{{values}}` and tags such as `<0>…</0>`, which stand for a link or another element of the page. A key missing in a language is shown in English.

### Add a text

Add the key to every locale, then use it:

- HTML: `<h1 data-i18n="client.meetings">Meetings</h1>`, or `data-i18n="[placeholder]client.searchRooms"` for an attribute. The English text stays in the page as the default content.
- JavaScript: `t('client.loadedName', { name })`. Escape values with `escapeHtml` when the result is used as HTML.
- Plurals: `t('client.recipientCount', { count })`, with one key per [plural form](https://www.i18next.com/translation-function/plurals) of the language (`recipientCount_one`, `recipientCount_other`...).
- API messages: add the English message as a key of the `server` section and show it with `tServer(message)`.

`npm test` checks that all the locales have the same keys, values, tags and plural forms, and that the pages only use existing keys.

### Add a language

1. Copy `frontend/locales/en.json` to `frontend/locales/<code>.json` and translate it.
2. Add the language to `LANGUAGES` in `frontend/js/i18n.js` and, if it is written right-to-left, to `RTL_LANGUAGES`.
3. Add its code to `LANGUAGES` in `test/i18n.test.js`.

In the stylesheets, use logical properties (`margin-inline-start`, `inset-inline-end`, `text-align: start`) instead of left and right, so right-to-left languages are mirrored automatically.
