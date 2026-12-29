'use strict';

// Services (`allow`) and room names (`allowedRooms`) an admin granted to a user; 'ALL' and '*' mean no restriction.
// Pass only the values the user is choosing. Returns an error message, or null when allowed.
function roomAccessError(user, { type, room }) {
    if (!user || user.role === 'admin') return null;
    const services = user.allow?.length ? user.allow : ['ALL'];
    if (type !== undefined && !services.includes('ALL') && !services.includes(type)) {
        return 'Your account cannot use this service';
    }
    const rooms = user.allowedRooms || ['*'];
    if (room !== undefined && !rooms.includes('*') && !rooms.includes(room)) {
        return 'Your account cannot use this room name';
    }
    return null;
}

module.exports = { roomAccessError };
