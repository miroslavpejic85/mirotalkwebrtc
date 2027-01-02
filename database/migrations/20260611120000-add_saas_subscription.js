module.exports = {
    async up(db, client) {
        // Only fill in missing fields: a plan that is already stored must never be reset (idempotent).
        for (const field of ['subscriptionType', 'subscriptionStatus', 'subscriptionExpiresAt']) {
            await db.collection('users').updateMany({ [field]: { $exists: false } }, { $set: { [field]: null } });
        }
    },
    async down(db, client) {
        await db.collection('users').updateMany(
            {},
            {
                $unset: {
                    subscriptionType: '',
                    subscriptionStatus: '',
                    stripeCustomerId: '',
                    stripeSubscriptionId: '',
                    subscriptionExpiresAt: '',
                },
            }
        );
    },
};
