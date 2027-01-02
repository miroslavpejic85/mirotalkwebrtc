'use strict';

const User = require('../models/users');
const utils = require('./utils');
const logs = require('./logs');

const log = new logs('Usernames');

// Usernames are not unique in older databases, so a unique index is not possible: check every new one here.
const USERNAME_EXISTS_RESPONSE = {
    code: 'USERNAME_EXISTS',
    message: 'This username is already in use. Please choose another one.',
};
const USERNAME_IS_EMAIL_RESPONSE = {
    code: 'USERNAME_IS_EMAIL',
    message: 'The username cannot be the email address of someone else.',
};

const normalize = (value) =>
    String(value ?? '')
        .trim()
        .toLowerCase();

// Accounts of .env keep their username even before they are created.
function getReservedAccounts() {
    const { ADMIN_USERNAME, ADMIN_EMAIL, USER_DEMO_MODE, USER_DEMO_USERNAME, USER_DEMO_EMAIL } = process.env;
    return [
        { username: ADMIN_USERNAME, email: ADMIN_EMAIL },
        ...(USER_DEMO_MODE === 'true' ? [{ username: USER_DEMO_USERNAME, email: USER_DEMO_EMAIL }] : []),
    ].filter((account) => account.username && account.email);
}

const isEmailOfSomeoneElse = (username, email) =>
    utils.isValidEmail(String(username).trim()) === true && normalize(username) !== normalize(email);

// Returns the response to send when the account with this email cannot take the username, otherwise null.
async function getUsernameError(username, email, userId) {
    if (isEmailOfSomeoneElse(username, email)) return USERNAME_IS_EMAIL_RESPONSE;
    const reserved = getReservedAccounts().find((account) => normalize(account.username) === normalize(username));
    if (reserved) return normalize(reserved.email) === normalize(email) ? null : USERNAME_EXISTS_RESPONSE;
    const query = { username: String(username).trim(), ...(userId && { _id: { $ne: userId } }) };
    // Strength 2 ignores upper and lower case.
    const taken = await User.findOne(query).collation({ locale: 'en', strength: 2 }).select('_id').lean();
    return taken ? USERNAME_EXISTS_RESPONSE : null;
}

// The account that other MiroTalk apps mean by an email or username. The email always wins, and a username shared by
// more accounts belongs to nobody: otherwise a user could sign in to those apps under the name of another one.
async function findUserByEmailOrUsername(email, username) {
    const userByEmail = email ? await User.findOne({ email }) : null;
    if (userByEmail) return userByEmail;
    const name = username || email;
    if (!name) return null;
    const users = await User.find({ username: name }).limit(2);
    if (users.length > 1) log.warn('Username shared by more accounts, sign in with the email instead', { name });
    if (users.length !== 1 || isEmailOfSomeoneElse(name, users[0].email)) return null;
    return users[0];
}

module.exports = { getUsernameError, findUserByEmailOrUsername };
