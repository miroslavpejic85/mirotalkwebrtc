module.exports = {
    async up(db) {
        // Google / Outlook calendar sync for public bookings: one connection per user and provider.
        await db.createCollection('calendarconnections').catch(() => {});
        await db.collection('calendarconnections').createIndex({ userId: 1, provider: 1 }, { unique: true });
        await db.collection('calendarconnections').createIndex({ userId: 1 });
        // Events created in the host calendar for each booking (idempotent).
        await db
            .collection('bookings')
            .updateMany({ externalEvents: { $exists: false } }, { $set: { externalEvents: [] } });
    },

    async down(db) {
        await db.collection('bookings').updateMany({}, { $unset: { externalEvents: '' } });
        await db
            .collection('calendarconnections')
            .drop()
            .catch(() => {});
    },
};
