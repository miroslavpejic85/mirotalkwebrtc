'use strict';

// Meeting types: every existing booking page becomes one default meeting type with the same settings,
// and existing bookings are linked to it. Old /book/<slug> links keep working (a single type opens directly).
const RULE_FIELDS = [
    'roomType',
    'durationMinutes',
    'bufferBeforeMinutes',
    'bufferAfterMinutes',
    'minimumNoticeMinutes',
    'bookingWindowDays',
];

function slugify(value) {
    const slug = String(value || '')
        .toLowerCase()
        .normalize('NFKD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 50)
        .replace(/-+$/, '');
    return slug.length >= 3 && !['cancel', 'slots', 'reschedule'].includes(slug) ? slug : 'meeting';
}

module.exports = {
    async up(db) {
        const eventTypes = db.collection('eventtypes');
        await db.createCollection('eventtypes').catch(() => {});
        await eventTypes.createIndex({ profileId: 1, slug: 1 }, { unique: true });
        await eventTypes.createIndex({ userId: 1 });
        await db.collection('bookings').createIndex({ eventTypeId: 1 });

        const profiles = db.collection('bookingprofiles').find({});
        for await (const profile of profiles) {
            let type = await eventTypes.findOne({ profileId: profile._id }, { sort: { position: 1, createdAt: 1 } });
            if (!type) {
                const now = new Date();
                const doc = {
                    profileId: profile._id,
                    userId: profile.userId,
                    slug: slugify(profile.title),
                    title: profile.title || 'Meet with me',
                    description: profile.description || '',
                    enabled: true,
                    position: 0,
                    createdAt: now,
                    updatedAt: now,
                };
                for (const field of RULE_FIELDS) {
                    if (profile[field] !== undefined && profile[field] !== null) doc[field] = profile[field];
                }
                const inserted = await eventTypes.insertOne(doc);
                type = { _id: inserted.insertedId, title: doc.title };
            }
            await db
                .collection('bookings')
                .updateMany(
                    { profileId: profile._id, eventTypeId: { $exists: false } },
                    { $set: { eventTypeId: type._id, eventTypeTitle: type.title || profile.title || '' } }
                );
        }
    },

    async down(db) {
        await db.collection('bookings').updateMany({}, { $unset: { eventTypeId: '', eventTypeTitle: '' } });
        await db
            .collection('bookings')
            .dropIndex('eventTypeId_1')
            .catch(() => {});
        await db
            .collection('eventtypes')
            .drop()
            .catch(() => {});
    },
};
