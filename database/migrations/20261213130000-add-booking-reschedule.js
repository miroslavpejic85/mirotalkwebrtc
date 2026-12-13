module.exports = {
    async up(db) {
        // Guest rescheduling: how many times each booking was moved (idempotent).
        await db
            .collection('bookings')
            .updateMany({ rescheduleCount: { $exists: false } }, { $set: { rescheduleCount: 0 } });
    },

    async down(db) {
        await db.collection('bookings').updateMany({}, { $unset: { rescheduleCount: '', rescheduledAt: '' } });
    },
};
