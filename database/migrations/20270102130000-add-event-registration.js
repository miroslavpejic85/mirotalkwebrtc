module.exports = {
    async up(db) {
        // Event registration: off for existing events until the host turns it on (idempotent).
        const events = db.collection('events');
        await events.updateMany({ registrationEnabled: { $exists: false } }, { $set: { registrationEnabled: false } });
        await events.updateMany({ registeredCount: { $exists: false } }, { $set: { registeredCount: 0 } });
        await events.createIndex({ 'reminders.status': 1, 'reminders.scheduledFor': 1 });
        await db.collection('eventregistrations').createIndex({ eventId: 1, email: 1 }, { unique: true });
        await db.collection('eventregistrations').createIndex({ userId: 1 });
    },

    async down(db) {
        await db
            .collection('eventregistrations')
            .drop()
            .catch(() => {});
        await db
            .collection('events')
            .dropIndex('reminders.status_1_reminders.scheduledFor_1')
            .catch(() => {});
        await db
            .collection('events')
            .updateMany({}, { $unset: { registrationEnabled: '', registeredCount: '', capacity: '', reminders: '' } });
    },
};
