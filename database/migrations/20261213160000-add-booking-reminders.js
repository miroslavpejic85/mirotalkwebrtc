module.exports = {
    async up(db) {
        // Booking reminders: existing meeting types get the default schedule (24 h and 1 h before).
        await db
            .collection('eventtypes')
            .updateMany({ reminderOffsets: { $exists: false } }, { $set: { reminderOffsets: [1440, 60] } });
        await db.collection('bookings').createIndex({ status: 1, 'reminders.status': 1, 'reminders.scheduledFor': 1 });
    },

    async down(db) {
        await db.collection('eventtypes').updateMany({}, { $unset: { reminderOffsets: '' } });
        await db.collection('bookings').updateMany({}, { $unset: { reminders: '', manageToken: '' } });
        await db
            .collection('bookings')
            .dropIndex('status_1_reminders.status_1_reminders.scheduledFor_1')
            .catch(() => {});
    },
};
