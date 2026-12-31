'use strict';

// Shared by the public booking and event pages.
// Keeps the browser toolbar in the theme's background colour, also when an Auto theme switches.
function syncBrowserColor() {
    const canvas = getComputedStyle(document.documentElement).getPropertyValue('--canvas').trim();
    if (canvas) document.querySelector('meta[name="theme-color"]').content = canvas;
}

syncBrowserColor();
window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', syncBrowserColor);
