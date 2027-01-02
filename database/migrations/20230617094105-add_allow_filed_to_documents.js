module.exports = {
    async up(db, client) {
        await db.collection('users').updateMany({ allow: { $exists: false } }, { $set: { allow: ['ALL'] } });
    },
    async down(db, client) {
        await db.collection('users').updateMany({}, { $unset: { allow: '' } });
    },
};
