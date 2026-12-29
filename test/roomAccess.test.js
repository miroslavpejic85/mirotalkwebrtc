'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { roomAccessError } = require('../backend/common/roomAccess');

test('services and room names are limited to what the admin allowed', () => {
    const limited = { role: 'guest', allow: ['P2P'], allowedRooms: ['team'] };

    assert.equal(roomAccessError(limited, { type: 'P2P', room: 'team' }), null);
    assert.match(roomAccessError(limited, { type: 'SFU', room: 'team' }), /service/);
    assert.match(roomAccessError(limited, { type: 'P2P', room: 'other' }), /room name/);
    // Unchanged values are not passed, so existing rooms stay editable.
    assert.equal(roomAccessError(limited, {}), null);
    assert.equal(roomAccessError({ ...limited, role: 'admin' }, { type: 'SFU', room: 'other' }), null);
    assert.equal(roomAccessError({ allow: ['ALL'], allowedRooms: ['*'] }, { type: 'SFU', room: 'x' }), null);
});
