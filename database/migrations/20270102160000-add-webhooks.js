module.exports = {
    async up(db) {
        // Webhooks: addresses that receive bookings and registrations, and the requests still to be sent (idempotent).
        await db.collection('webhooks').createIndex({ userId: 1 });
        await db.collection('webhookdeliveries').createIndex({ webhookId: 1 });
        await db.collection('webhookdeliveries').createIndex({ nextAttemptAt: 1 });
    },

    async down(db) {
        for (const name of ['webhookdeliveries', 'webhooks']) {
            await db
                .collection(name)
                .drop()
                .catch(() => {});
        }
    },
};
