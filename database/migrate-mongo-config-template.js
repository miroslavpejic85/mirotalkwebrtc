// migrate-mongo configuration used by `npm run migrate`: the database comes from .env.
// Copy it to migrate-mongo-config.js only if you run the migrate-mongo CLI yourself with other settings.

const path = require('path');

require('dotenv').config({ path: path.join(__dirname, '../.env'), quiet: true });

const config = {
    mongodb: {
        url: process.env.MONGO_URL || 'mongodb://localhost:27017',

        databaseName: process.env.MONGO_DATABASE || 'mirotalk',

        options: {
            // useNewUrlParser: true, // removes a deprecation warning when connecting
            // useUnifiedTopology: true, // removes a deprecating warning when connecting
            // connectTimeoutMS: 3600000,   // increase connection timeout to 1 hour
            // socketTimeoutMS: 3600000,    // increase socket timeout to 1 hour
        },
    },

    // Absolute, so it works from any folder.
    migrationsDir: path.join(__dirname, 'migrations'),

    // The mongodb collection where the applied changes are stored. Only edit this when really necessary.
    changelogCollectionName: 'changelog',

    // The file extension to create migrations and search for in migration dir
    migrationFileExtension: '.js',

    // Enable the algorithm to create a checksum of the file contents and use that in the comparison to determine
    // if the file should be run.  Requires that scripts are coded to be run multiple times.
    useFileHash: false,

    // Don't change this, unless you know what you're doing
    moduleSystem: 'commonjs',
};

module.exports = config;
