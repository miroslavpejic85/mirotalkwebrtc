module.exports = {
    async up(db) {
        // Two-factor sign-in (TOTP): off for existing users until they turn it on (idempotent).
        await db
            .collection('users')
            .updateMany({ twoFactorEnabled: { $exists: false } }, { $set: { twoFactorEnabled: false } });
    },

    async down(db) {
        // Rolling back removes every two-factor secret and backup code: users sign in with the password only.
        await db.collection('users').updateMany(
            {},
            {
                $unset: {
                    twoFactorEnabled: '',
                    twoFactorEnabledAt: '',
                    twoFactorSecret: '',
                    twoFactorPendingSecret: '',
                    twoFactorBackupCodes: '',
                    twoFactorLastUsedStep: '',
                    twoFactorFailedAttempts: '',
                    twoFactorLockedUntil: '',
                },
            }
        );
    },
};
