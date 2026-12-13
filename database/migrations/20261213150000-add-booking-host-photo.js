module.exports = {
    async up(db) {
        // Optional host photo (https URL) on public booking pages (idempotent).
        await db.collection('bookingprofiles').updateMany({ photoUrl: { $exists: false } }, { $set: { photoUrl: '' } });
    },

    async down(db) {
        await db.collection('bookingprofiles').updateMany({}, { $unset: { photoUrl: '' } });
    },
};
