#!/bin/sh

# Creates .env from .env.template with private random secrets. An existing .env is never changed.
# Usage: npm run env (or: sh scripts/create-env.sh)

set -eu

cd "$(dirname "$0")/.."

if [ -e .env ]; then
    echo 'Keeping existing .env'
    exit 0
fi

random_hex() {
    od -An -N"$1" -tx1 /dev/urandom | tr -d ' \n'
}

JWT_KEY="$(random_hex 32)"
API_SECRET_KEY="$(random_hex 32)"
SESSION_SECRET="$(random_hex 32)"
# The prefix satisfies the password rules (upper and lower case letters, a number and a symbol).
ADMIN_PASSWORD="Aa1-$(random_hex 12)"
MONGO_PASSWORD="$(random_hex 24)"

# MongoDB sets its password only when it creates the database, so existing data keeps the old one.
if [ -d .mongodb_data ] || [ -d .mongodb_data_local ]; then
    MONGO_PASSWORD='rootpassword'
    echo 'Existing MongoDB data found: MONGO_PASSWORD keeps its default value, see https://docs.mirotalk.com/mirotalk-web/self-hosting/#mongodb-password-and-port to change it'
fi

sed \
    -e "s|^JWT_KEY=.*|JWT_KEY=${JWT_KEY}|" \
    -e "s|^API_SECRET_KEY=.*|API_SECRET_KEY=${API_SECRET_KEY}|" \
    -e "s|^SESSION_SECRET=.*|SESSION_SECRET='${SESSION_SECRET}'|" \
    -e "s|^ADMIN_PASSWORD=.*|ADMIN_PASSWORD=${ADMIN_PASSWORD}|" \
    -e "/^#*MONGO_/s|rootpassword|${MONGO_PASSWORD}|" \
    .env.template > .env

echo 'Created .env with new random secrets. Set ADMIN_EMAIL and ADMIN_USERNAME in it, then sign up with them and ADMIN_PASSWORD.'
