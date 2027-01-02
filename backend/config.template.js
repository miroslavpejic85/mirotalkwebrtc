'use strict';

const parsePriceIds = (value) =>
    (value || '')
        .split(',')
        .map((id) => id.trim())
        .filter(Boolean);

module.exports = {
    // Used when the browser language is not translated in frontend/locales, see https://docs.mirotalk.com/mirotalk-web/i18n/.
    Language: 'en', // https://en.wikipedia.org/wiki/List_of_ISO_639_language_codes
    App: {
        Name: 'MiroTalk WEB',
        Logo: '../Images/logo.png',
        Image: '../Images/mirotalk-web.png', // the default image plays the demo video on the home page; a custom image replaces it
        ShowVersion: true, // show app version in home footer and dashboard settings
    },
    OG: {
        type: 'app-webrtc',
        siteName: 'MiroTalk WebRTC',
        title: 'MiroTalk WEB - Open Source WebRTC Video SaaS Platform',
        description:
            'Build your own video SaaS with MiroTalk WEB, an open-source self-hosted WebRTC platform for user accounts, meeting scheduling, dashboards, subscription plans, customer management and branded video communication.',
        image: 'https://webrtc.mirotalk.com/Images/mirotalk-web.png',
        url: 'https://webrtc.mirotalk.com',
    },
    Author: {
        Email: 'miroslav.pejic.85@gmail.com',
    },
    MiroTalk: {
        P2P: {
            Visible: true,
            Label: 'MiroTalk P2P',
            Home: 'https://p2p.mirotalk.com',
            Room: 'https://p2p.mirotalk.com/newcall',
            Join: 'https://p2p.mirotalk.com/join/',
            GitHub: {
                Visible: true,
                Repo: 'https://github.com/miroslavpejic85/mirotalk',
                Star: 'https://github.com/miroslavpejic85/mirotalk/stargazers',
                Shields: 'https://img.shields.io/github/stars/miroslavpejic85/mirotalk?style=flat',
            },
        },
        SFU: {
            Visible: true,
            Protected: false, // host_protected or user_auth enabled
            Label: 'MiroTalk SFU',
            Home: 'https://sfu.mirotalk.com',
            Room: 'https://sfu.mirotalk.com/newroom',
            Join: 'https://sfu.mirotalk.com/join/',
            GitHub: {
                Visible: true,
                Repo: 'https://github.com/miroslavpejic85/mirotalksfu',
                Star: 'https://github.com/miroslavpejic85/mirotalksfu/stargazers',
                Shields: 'https://img.shields.io/github/stars/miroslavpejic85/mirotalksfu?style=flat',
            },
        },
        C2C: {
            Visible: true,
            Label: 'MiroTalk C2C',
            Home: 'https://c2c.mirotalk.com',
            Room: 'https://c2c.mirotalk.com/?room=',
            GitHub: {
                Visible: true,
                Repo: 'https://github.com/miroslavpejic85/mirotalkc2c',
                Star: 'https://github.com/miroslavpejic85/mirotalkc2c/stargazers',
                Shields: 'https://img.shields.io/github/stars/miroslavpejic85/mirotalkc2c?style=flat',
            },
        },
        BRO: {
            Visible: true,
            Label: 'MiroTalk BRO',
            Home: 'https://bro.mirotalk.com',
            Broadcast: 'https://bro.mirotalk.com/broadcast?id=',
            Viewer: 'https://bro.mirotalk.com/viewer?id=',
            GitHub: {
                Visible: true,
                Repo: 'https://github.com/miroslavpejic85/mirotalkbro',
                Star: 'https://github.com/miroslavpejic85/mirotalkbro/stargazers',
                Shields: 'https://img.shields.io/github/stars/miroslavpejic85/mirotalkbro?style=flat',
            },
        },
        CME: {
            Visible: true,
            Label: 'MiroTalk CME',
            Home: 'https://cme.mirotalk.com',
            Room: 'https://cme.mirotalk.com/?room=',
            GitHub: {
                Visible: true,
                Repo: 'https://github.com/miroslavpejic85/call-me',
                Star: 'https://github.com/miroslavpejic85/call-me/stargazers',
                Shields: 'https://img.shields.io/github/stars/miroslavpejic85/call-me?style=flat',
            },
        },
        LK: {
            Visible: false, // enable only if the LK server allows this origin via EMBED_ALLOWED_ORIGINS (iframe)
            Label: 'MiroTalk LK',
            Home: 'https://lk.miro.talk',
            Room: 'https://lk.miro.talk/?room=',
            GitHub: {
                Visible: true,
                Repo: 'https://github.com/miroslavpejic85/mirotalk-lk',
                Star: 'https://github.com/miroslavpejic85/mirotalk-lk/stargazers',
                Shields: 'https://img.shields.io/github/stars/miroslavpejic85/mirotalk-lk?style=flat',
            },
        },
        RND: {
            Visible: true,
            Label: 'MiroTalk RND',
            Home: 'https://rnd.mirotalk.com',
            GitHub: {
                Visible: true,
                Repo: 'https://github.com/miroslavpejic85/mirotalkrnd',
                Star: 'https://github.com/miroslavpejic85/mirotalkrnd/stargazers',
                Shields: 'https://img.shields.io/github/stars/miroslavpejic85/mirotalkrnd?style=flat',
            },
        },
    },
    HTML: {
        about: {
            enabled: false,
            url: 'https://docs.mirotalk.com/sites/web',
        },
        support: {
            enabled: false,
            url: 'https://discord.gg/rgGYfeYW3N',
        },
        feedback: {
            enabled: false,
            url: 'https://mirotalk.questionpro.com/t/AUs7VZ9lb8',
        },
        profile: {
            enabled: false,
            url: 'https://www.linkedin.com/in/miroslav-pejic-976a07101/',
        },
        projects: false,
        santaHat: (process.env.SHOW_SANTA_HAT ?? process.env.SHOW_SNOW) !== 'false', // seasonal Santa hat on the home logo in Dec/Jan (default on, legacy SHOW_SNOW honored)
        //...
    },
    LEGAL: {
        policyVersion: process.env.LEGAL_POLICY_VERSION || '2026-09-18',
        operatorName: process.env.LEGAL_OPERATOR_NAME || 'MiroTalk WEB deployment operator',
        contactEmail: process.env.LEGAL_CONTACT_EMAIL || 'miroslav.pejic.85@gmail.com',
        forumUrl: process.env.LEGAL_FORUM_URL || 'https://discord.gg/rgGYfeYW3N',
        governingLaw:
            process.env.LEGAL_GOVERNING_LAW ||
            'the laws applicable in the jurisdiction where the deployment operator is established',
    },
    ANALYTICS: {
        enabled: process.env.UMAMI_ENABLED !== 'false',
        scriptUrl: process.env.UMAMI_SCRIPT_URL || 'https://stats.mirotalk.com/script.js',
        websiteId: process.env.UMAMI_WEBSITE_ID || 'fbaf621d-b2da-4b33-a2f2-43f8f0037663',
    },
    BUTTONS: {
        setRandomRoom: true,
        copyRoom: true,
        shareRoom: true,
        sendEmail: true,
        sendSmSInvitation: true,
        joinInternal: true,
        joinExternal: true,
        updateRow: true,
        delRow: true,
    },
    EMAIL_INVITATION: {
        // Feature flag exposed to the frontend so it can render the
        // "Send Invitation (Server)" action alongside the existing mailto: "Send Email".
        // Reads from process.env so a single env var controls behavior end-to-end.
        serverSide: process.env.EMAIL_INVITATION_SERVER_SIDE === 'true' || false,
        maxRecipients: Number(process.env.EMAIL_INVITATION_MAX_RECIPIENTS) || 50,
        // Recurring weekly invitations. Requires serverSide=true and the email queue worker.
        recurring:
            (process.env.EMAIL_INVITATION_SERVER_SIDE === 'true' &&
                process.env.EMAIL_INVITATION_RECURRING !== 'false') ||
            false,
        // One-shot reminders sent before a scheduled room starts.
        reminders:
            (process.env.EMAIL_INVITATION_SERVER_SIDE === 'true' &&
                process.env.EMAIL_INVITATION_REMINDERS !== 'false') ||
            false,
    },
    SAAS: {
        // SaaS (paid subscription) mode. When disabled, the platform behaves
        // exactly as a self-hosted install (no subscription checks, no Stripe).
        // Only non-secret values are exposed here, since the whole config object
        // is served to the frontend via GET /config. The Stripe secret key and
        // webhook secret are read directly from process.env in backend/lib/stripe.js.
        enabled: process.env.SAAS === 'true' || false,
        stripePublishableKey: process.env.STRIPE_PUBLISHABLE_KEY || '',
        monthlyPriceId: process.env.STRIPE_MONTHLY_PRICE_ID || '',
        yearlyPriceId: process.env.STRIPE_YEARLY_PRICE_ID || '',
        lifetimePriceId: process.env.STRIPE_LIFETIME_PRICE_ID || '',
        // Older Price IDs (comma-separated) still recognized for existing subscribers/purchases.
        legacyMonthlyPriceIds: parsePriceIds(process.env.STRIPE_LEGACY_MONTHLY_PRICE_IDS),
        legacyYearlyPriceIds: parsePriceIds(process.env.STRIPE_LEGACY_YEARLY_PRICE_IDS),
        legacyLifetimePriceIds: parsePriceIds(process.env.STRIPE_LEGACY_LIFETIME_PRICE_IDS),
        promo: {
            active: process.env.STRIPE_PROMO_ACTIVE === 'true',
            text: (process.env.STRIPE_PROMO_TEXT || '').trim(),
            regularPrices: {
                monthly: '$9',
                yearly: '$79',
                lifetime: '$199',
            },
        },
        pricing: {
            monthly: '$9',
            yearly: '$79',
            lifetime: '$199',
        },
    },
};
