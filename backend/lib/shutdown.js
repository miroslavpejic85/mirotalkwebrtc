'use strict';

const logs = require('../common/logs');

const log = new logs('Shutdown');

// Docker sends SIGKILL 10 s after SIGTERM: leave before that.
const TIMEOUT_MS = 8000;

/**
 * Build the SIGTERM/SIGINT handler: stop taking requests, let running requests and background jobs finish,
 * then close the database. A second signal, or the timeout, exits at once.
 *
 * @param {object} options
 * @param {() => import('http').Server | null} options.getServer
 * @param {Array<{ stop: () => Promise<void> }>} options.jobs
 * @param {() => Promise<void>} options.closeDatabase
 */
function createShutdown({ getServer, jobs, closeDatabase, exit = process.exit, timeoutMs = TIMEOUT_MS }) {
    let started = false;

    return async function shutdown(signal) {
        if (started) return exit(1);
        started = true;
        log.info('Shutting down', { signal });

        const deadline = setTimeout(() => {
            log.warn('Shutdown timed out, some work was interrupted', { timeoutMs });
            exit(1);
        }, timeoutMs);

        try {
            const server = getServer();
            const serverClosed = server ? new Promise((resolve) => server.close(resolve)) : null;
            await Promise.all([serverClosed, ...jobs.map((job) => job.stop())]);
            await closeDatabase();
            clearTimeout(deadline);
            exit(0);
        } catch (error) {
            clearTimeout(deadline);
            log.error('Shutdown error', error);
            exit(1);
        }
    };
}

module.exports = { createShutdown };
