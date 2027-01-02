# MiroTalk WEB - Self Hosting

### How can I self-host MiroTalk WEB on my own server?

[https://docs.mirotalk.com/mirotalk-web/self-hosting/](https://docs.mirotalk.com/mirotalk-web/self-hosting/)

### The app refuses to start because of default secrets

`JWT_KEY`, `API_SECRET_KEY`, `ADMIN_PASSWORD` and, with OIDC, `SESSION_SECRET` must not be empty or keep the default values of older `.env.template` files: those are public, so anyone could sign in as admin. New installs get random values from `npm run env` (or `sh scripts/create-env.sh`). For an existing `.env`, set each one yourself, for example with the output of:

```bash
openssl rand -hex 32
```

Before you change them:

- **`JWT_KEY`**: everyone is signed out. Users with two-factor sign-in need an admin to reset it (Users > Disable two-factor sign-in), and an admin who uses it should turn it off first. Hosts must reconnect their calendars, unless `CALENDAR_SYNC_ENCRYPTION_KEY` is set. Cancel links in event registration emails already sent stop working.
- **`API_SECRET_KEY`**: set the same value in the MiroTalk apps that call this API.
- **`ADMIN_PASSWORD`**: if the admin account already exists, sign in and use Change password first, then set the same value here.

### SFU tokens fail with a 403 error

MiroTalk SFU refuses its old default API key. Set the same private value as `API_KEY_SECRET` in the MiroTalk SFU `.env` and `MIROTALK_SFU_API_KEY_SECRET` in the MiroTalk WEB `.env`, then restart both. The SFU also needs `API_ALLOW_TOKEN=true`.

With `SFU.Protected: true`, the SFU must check users with MiroTalk WEB (`HOST_USERS_FROM_DB=true` in the SFU `.env`): SFU tokens carry a temporary pass instead of the user's password, so a separate `HOST_USERS` list cannot match it.

### A user cannot log in to MiroTalk SFU with the username

Older versions allowed the same username for more than one account. MiroTalk SFU (`HOST_USERS_FROM_DB=true`) refuses a shared username, because it cannot tell who it belongs to: log in there with the email, or change one of the usernames. MiroTalk WEB sign-in is not affected. To list them, run this in `mongosh`:

```js
db.users.aggregate([
    { $group: { _id: { $toLower: '$username' }, count: { $sum: 1 }, emails: { $push: '$email' } } },
    { $match: { count: { $gt: 1 } } },
]);
```

### MongoDB password and port

The compose templates publish MongoDB on `127.0.0.1` only. If your `docker-compose.yml` is older, change the port line to `'127.0.0.1:${MONGO_PORT}:${MONGO_PORT}'`.

MongoDB reads `MONGO_PASSWORD` only when it creates the database. To change it later, run this in `mongosh`, then update `MONGO_PASSWORD` and `MONGO_URL` in `.env`:

```js
db.getSiblingDB('admin').changeUserPassword('root', 'new-password');
```

### Update to a new version

[Back up the database](../database/README.md#full-database-backup-recommended), update, then run the [database migrations](../database/README.md#run-the-migrations). They add the fields and indexes that new features need, and skip what is already applied:

```bash
# Docker
git pull
docker-compose pull mirotalkwebrtc # only the app: a new major MongoDB version may not start on existing data
docker-compose up -d
docker-compose exec mirotalkwebrtc npm run migrate

# Node.js
git pull
npm install
npm run migrate
npm start
```

For a script that does all of this, backup included, see [Updating Your Instance](https://docs.mirotalk.com/mirotalk-web/self-hosting/#updating-your-instance).

### Health check

`GET /health` returns `200` when the app is running and MongoDB is connected, `503` otherwise. The Docker image uses it, so `docker ps` shows the container as `healthy` or `unhealthy`. You can point an uptime monitor at it too.

### Behind a reverse proxy

Rate limits use the client IP address. Proxies on the same host or private network work without setup. For more than one proxy, or a CDN such as Cloudflare, set `TRUST_PROXY` (see `.env.template`).

### OIDC

Sign-in requires `email_verified: true` from your identity provider. If it verifies addresses but does not send this claim, set `OIDC_REQUIRE_EMAIL_VERIFIED=false`. Local sign-up is off while OIDC is on.

---
