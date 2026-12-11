'use strict';

// https://github.com/mikecao/umami

// Funnel events can fire before the async Umami script has loaded, so queue them until it is ready.
// Only plan names and simple flags are sent, never personal data.
const ANALYTICS_QUEUE_LIMIT = 50;
const pendingAnalyticsEvents = [];
let analyticsState = 'loading'; // loading | ready | disabled

function trackEvent(name, data) {
    if (analyticsState === 'disabled') return;
    if (analyticsState === 'ready' && window.umami) {
        window.umami.track(name, data);
        return;
    }
    if (pendingAnalyticsEvents.length < ANALYTICS_QUEUE_LIMIT) pendingAnalyticsEvents.push([name, data]);
}

function setAnalyticsState(state) {
    analyticsState = state;
    const events = pendingAnalyticsEvents.splice(0);
    if (state === 'ready') events.forEach(([name, data]) => trackEvent(name, data));
}

async function loadUmami() {
    try {
        const response = await fetch('/app-config');
        if (!response.ok) throw new Error(`Unable to load analytics configuration (${response.status})`);

        const { analytics } = await response.json();
        if (!analytics?.enabled) return setAnalyticsState('disabled');
        if (!analytics.scriptUrl || !analytics.websiteId) throw new Error('Umami configuration is incomplete');

        const scriptUrl = new URL(analytics.scriptUrl, window.location.origin);
        if (!['http:', 'https:'].includes(scriptUrl.protocol)) throw new Error('Umami script URL is invalid');

        const script = document.createElement('script');
        script.async = true;
        script.src = scriptUrl.href;
        script.dataset.websiteId = analytics.websiteId;
        script.onload = () => setAnalyticsState(window.umami ? 'ready' : 'disabled');
        script.onerror = () => setAnalyticsState('disabled');
        document.head.appendChild(script);
    } catch (error) {
        setAnalyticsState('disabled');
        console.warn('Umami is unavailable', error.message);
    }
}

loadUmami();
