'use strict';

// Used by the Docker HEALTHCHECK: exits with 0 when the server answers and its database is connected.

require('dotenv').config({ quiet: true });

fetch(`http://127.0.0.1:${process.env.SERVER_PORT}/health`, { signal: AbortSignal.timeout(4000) })
    .then((response) => process.exit(response.ok ? 0 : 1))
    .catch(() => process.exit(1));
