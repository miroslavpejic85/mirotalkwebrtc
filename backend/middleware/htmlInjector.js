const fs = require('fs');
const path = require('path');

const packageJson = require('../../package.json');
const logs = require('../common/logs');
const { DEFAULT_BOOKING_THEME } = require('../common/bookingThemes');

const log = new logs('HtmlInjector');

const DEFAULT_GOVERNING_LAW = 'the laws applicable in the jurisdiction where the deployment operator is established';

// Let a replaced file settle before reading it
const RELOAD_DELAY_MS = 100;

function escapeHtml(value) {
    return String(value ?? '')
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&#039;');
}

function getUrlOrigin(value) {
    try {
        return new URL(value).origin;
    } catch {
        return '';
    }
}

class HtmlInjector {
    constructor(filesPath, config) {
        this.filesPath = filesPath; // Array of file paths to cache
        this.cache = {}; // Object to store cached files
        this.pages = []; // Content of the cached files, replaced on every change
        this.config = config; // Configuration containing metadata (OG, title, etc.)
        this.injectData = this.getInjectData(); // Initialize dynamic injection data
        this.preloadPages(filesPath); // Preload pages at startup
        this.watchFiles(filesPath); // Watch files for changes
        log.info('filesPath cached', this.filesPath);
    }

    // Function to get dynamic data for injection (e.g., OG data, title, etc.)
    getInjectData() {
        const legal = this.config?.LEGAL || {};
        const analytics = this.config?.ANALYTICS || {};
        // Paid SaaS deployments have no free tier, so signup CTAs must not promise one.
        const saasEnabled = this.config?.SAAS?.enabled === true;
        // Reminders are optional, so only promise them when this deployment has them enabled.
        const remindersEnabled = this.config?.EMAIL_INVITATION?.reminders;
        const governingLaw = legal.governingLaw || DEFAULT_GOVERNING_LAW;
        return {
            APP_NAME: escapeHtml(this.config?.App?.Name || 'MiroTalk WEB'),
            APP_VERSION: this.config?.App?.ShowVersion === false ? '' : escapeHtml(`v${packageJson.version}`),
            // Read on every response, so a running server follows the new year
            get APP_YEAR() {
                return String(new Date().getFullYear());
            },
            APP_LANGUAGE: escapeHtml(this.config?.Language || 'en'),
            // The _KEY values are the translation keys (frontend/locales) of the English texts next to them.
            APP_SIGNUP_CTA_KEY: saasEnabled ? 'home.getStarted' : 'home.startFree',
            APP_SIGNUP_CTA: saasEnabled ? 'Get started' : 'Start free',
            APP_PLAN_NOTE_KEY: saasEnabled ? 'home.paidPlansCancelAnytime' : 'home.freeToStart',
            APP_PLAN_NOTE: saasEnabled ? 'Paid plans, cancel anytime.' : 'Free to start.',
            APP_SIGNUP_PLAN_NOTE_KEY: saasEnabled ? 'home.creatingAnAccountIsFree' : '',
            APP_SIGNUP_PLAN_NOTE: saasEnabled
                ? 'Creating an account is free. A paid plan is required to use your workspace.'
                : '',
            APP_FEATURE_EMAIL_KEY: remindersEnabled ? 'home.automaticEmailReminders' : 'home.inviteWithASingleLink',
            APP_FEATURE_EMAIL: remindersEnabled ? 'Automatic email reminders' : 'Invite with a single link',
            APP_BOOKING_THEME: DEFAULT_BOOKING_THEME,
            APP_EVENT_THEME: DEFAULT_BOOKING_THEME,
            OG_TYPE: this.config?.OG?.type || 'app-webrtc',
            OG_SITE_NAME: this.config?.OG?.siteName || 'MiroTalk WEB',
            OG_TITLE: this.config?.OG?.title || 'MiroTalk WEB - Open Source WebRTC Video SaaS Platform',
            OG_DESCRIPTION:
                this.config?.OG?.description ||
                'Build your own video SaaS with MiroTalk WEB, an open-source self-hosted WebRTC platform for user accounts, meeting scheduling, dashboards, subscription plans, customer management and branded video communication.',
            OG_IMAGE: this.config?.OG?.image || 'https://webrtc.mirotalk.com/Images/mirotalk-web.png',
            OG_URL: this.config?.OG?.url || 'https://webrtc.mirotalk.com',
            LEGAL_POLICY_VERSION: escapeHtml(legal.policyVersion || '2026-09-18'),
            LEGAL_OPERATOR_NAME: escapeHtml(legal.operatorName || 'MiroTalk WEB deployment operator'),
            LEGAL_CONTACT_EMAIL: escapeHtml(legal.contactEmail || 'miroslav.pejic.85@gmail.com'),
            LEGAL_FORUM_URL: escapeHtml(legal.forumUrl || 'https://discord.gg/rgGYfeYW3N'),
            // Only the default text can be translated; a custom one is shown as configured.
            LEGAL_GOVERNING_LAW_KEY: governingLaw === DEFAULT_GOVERNING_LAW ? 'terms.defaultGoverningLaw' : '',
            LEGAL_GOVERNING_LAW: escapeHtml(governingLaw),
            ANALYTICS_ORIGIN: escapeHtml(getUrlOrigin(analytics.scriptUrl)),
        };
    }

    // Seasonal Santa hat on the home logo (on unless SHOW_SANTA_HAT=false)
    replaceSantaHatSection(html) {
        return html.replace(/<!-- SANTA_HAT_START -->([\s\S]*?)<!-- SANTA_HAT_END -->/g, (_, content) =>
            this.config?.HTML?.santaHat !== false ? content : ''
        );
    }

    // Function to load a file into the cache
    loadFileToCache(filePath) {
        try {
            const content = fs.readFileSync(filePath, 'utf-8');
            this.cache[filePath] = this.replaceSantaHatSection(content); // Store the content in cache
            this.pages = Object.values(this.cache);
            return true;
        } catch (err) {
            log.error(`Error reading file: ${filePath}`, err);
            return false;
        }
    }

    // Function to preload pages into the cache
    preloadPages(filePaths) {
        filePaths.forEach((filePath) => this.loadFileToCache(filePath));
    }

    // Function to reload a changed file, keeping the cached copy while it is missing
    reloadFile(filePath) {
        if (!fs.existsSync(filePath)) {
            log.debug(`File missing, keep cached copy: ${filePath}`);
            return;
        }
        if (this.loadFileToCache(filePath)) {
            log.debug(`Reload the file ${filePath} into cache`);
        }
    }

    // Watch the parent directories: a watcher on the file itself is lost when git or an editor replaces it
    watchFiles(filePaths) {
        const timers = new Map();
        const directories = [...new Set(filePaths.map((filePath) => path.dirname(filePath)))];

        this.watchers = directories.map((directory) => {
            const files = filePaths.filter((filePath) => path.dirname(filePath) === directory);
            return fs.watch(directory, (_, filename) => {
                // filename is not guaranteed on every platform, reload the whole directory without it
                const changed = filename ? files.filter((file) => path.basename(file) === filename) : files;
                changed.forEach((filePath) => {
                    clearTimeout(timers.get(filePath));
                    timers.set(
                        filePath,
                        setTimeout(() => {
                            timers.delete(filePath);
                            this.reloadFile(filePath);
                        }, RELOAD_DELAY_MS)
                    );
                });
            });
        });
    }

    // Function to inject dynamic data (e.g., OG, TITLE, etc.) into a given file.
    // pageData overrides placeholders for this response only; values must already be HTML-safe.
    injectHtml(filePath, res, pageData = {}) {
        // return res.send(this.cache[filePath]);

        if (!this.cache[filePath] && !this.loadFileToCache(filePath)) {
            log.error(`File not cached: ${filePath}`);
            if (!res.headersSent) {
                return res.status(500).send('Server Error');
            }
            return;
        }

        try {
            // Replace configured metadata and legal placeholders.
            const modifiedHTML = this.cache[filePath].replace(/{{((?:APP|OG|LEGAL|ANALYTICS)_[A-Z_]+)}}/g, (_, key) => {
                return pageData[key] || this.injectData[key] || '';
            });

            if (!res.headersSent) {
                res.send(modifiedHTML);
            }
        } catch (error) {
            log.error('Error injecting HTML data:', error);
            if (!res.headersSent) {
                res.status(500).send('Server Error');
            }
        }
    }
}

module.exports = HtmlInjector;
