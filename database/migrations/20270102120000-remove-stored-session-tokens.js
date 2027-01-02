module.exports = {
    async up(db) {
        // Older versions kept the last session token of every user, with the encrypted password inside (idempotent).
        await db.collection('users').updateMany({ token: { $exists: true } }, { $unset: { token: '' } });
    },

    async down() {
        // Nothing to restore: sessions are never stored anymore.
    },
};
