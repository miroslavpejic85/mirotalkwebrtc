# Calendar sync (Google Calendar & Outlook)

Hosts can connect their **Google Calendar** and/or **Outlook (Microsoft 365)** calendar from **Availability > Calendar sync**. Each connected calendar has two switches:

| Switch                                | What it does                                                                                   |
| ------------------------------------- | ---------------------------------------------------------------------------------------------- |
| **Check for conflicts**               | Busy times in the calendar are removed from the public booking page and re-checked on booking. |
| **Add new bookings to this calendar** | Each confirmed booking is created as an event (with the join link) and deleted when canceled.  |

Events are created **without attendees**, so the provider sends no extra invitations: guests keep receiving the MiroTalk email with the `.ics` invite. Disconnecting a calendar keeps the events already created.

If a provider is unreachable or access was revoked, the booking page keeps working without that calendar's busy times and the host sees the error (and a reconnect hint) on the connection card.

In SaaS mode (`SAAS=true`), connecting a calendar requires an active paid plan, like publishing the booking page.

## Server configuration

A provider is offered to hosts only when both its client ID and client secret are set in `.env`:

```bash
CALENDAR_SYNC_GOOGLE_CLIENT_ID=
CALENDAR_SYNC_GOOGLE_CLIENT_SECRET=
CALENDAR_SYNC_MICROSOFT_CLIENT_ID=
CALENDAR_SYNC_MICROSOFT_CLIENT_SECRET=
CALENDAR_SYNC_MICROSOFT_TENANT=common
CALENDAR_SYNC_ENCRYPTION_KEY=
```

OAuth tokens are stored encrypted (AES-256-GCM) in MongoDB. The key is derived from `CALENDAR_SYNC_ENCRYPTION_KEY`, or from `JWT_KEY` when it is empty. Set a dedicated value if you rotate `JWT_KEY`: changing the key used for encryption requires hosts to reconnect their calendars.

The redirect URIs are built from `SERVER_URL`, so it must be the public URL of the app (for example `https://webrtc.example.com`).

## Google Calendar

1. Open the [Google Cloud console](https://console.cloud.google.com/) and create a project (or select an existing one).
2. **APIs & Services > Library**: search **Google Calendar API** and click **Enable**.
3. **Google Auth platform > Branding** (click **Get started** the first time): enter the app name, support email, audience **External**, and contact email, accept the policy and click **Create**.
4. **Google Auth platform > Audience > Test users**: add the Google accounts that may connect while the app is in _Testing_.
5. **Google Auth platform > Data Access > Add or remove scopes**: add `openid`, `.../auth/userinfo.email`, `https://www.googleapis.com/auth/calendar.freebusy` and `https://www.googleapis.com/auth/calendar.events` (paste the last two under **Manually add scopes**), then **Save**.
6. **Google Auth platform > Clients > Create client**:
    - Application type: **Web application**
    - Authorized redirect URI: `{SERVER_URL}/api/v1/booking/calendars/google/callback` (add one per environment, for example `http://localhost:9000/...` and `https://yourdomain.com/...`)
7. Copy the client ID and secret to `CALENDAR_SYNC_GOOGLE_CLIENT_ID` and `CALENDAR_SYNC_GOOGLE_CLIENT_SECRET`, then restart the server.

In _Testing_ only the listed test users can connect, and Google expires their refresh tokens after 7 days, so they need to reconnect weekly.

### Publishing Google for everyone

1. **Branding**: set the app logo, the home page (`https://yourdomain.com`), the privacy policy (`https://yourdomain.com/privacy`) and terms (`https://yourdomain.com/terms`) links, and add `yourdomain.com` under **Authorized domains**.
2. Verify ownership of that domain in [Google Search Console](https://search.google.com/search-console) with the same Google account that owns the Cloud project.
3. **Data Access**: for each calendar scope, explain why it is needed (for example: "freebusy hides the host's busy times from their public booking page; events adds confirmed bookings to the host's calendar and removes them on cancellation").
4. Record a short demo video, uploaded to YouTube as **Unlisted**. It should show the consent screen (with the URL bar visible) and both features in use: Availability > Connect Google Calendar, a busy time disappearing from the booking page, and a booking appearing in Google Calendar.
5. **Audience > Publish app**, then submit in the **Verification Center**. Google replies by email, usually within a few days to a few weeks.

The privacy policy (`/privacy`) already includes the required _Connected calendars_ section with the Google API Services User Data Policy / Limited Use statement. Bump `LEGAL_POLICY_VERSION` when deploying it.

After publishing, the 7-day token limit no longer applies. Until verification is approved, users see a "Google hasn't verified this app" warning (they can continue via **Advanced**), and new sign-ups are capped at 100 users.

## Outlook (Microsoft 365 / Outlook.com)

1. Open [Microsoft Entra admin center](https://entra.microsoft.com/) > **App registrations > New registration**.
2. Supported account types: choose **Accounts in any organizational directory and personal Microsoft accounts** to allow both work and Outlook.com calendars (matches `CALENDAR_SYNC_MICROSOFT_TENANT=common`).
3. Redirect URI: platform **Web**, `{SERVER_URL}/api/v1/booking/calendars/microsoft/callback`.
4. **API permissions > Add a permission > Microsoft Graph > Delegated**: `offline_access`, `openid`, `email`, `User.Read`, `Calendars.ReadWrite`.
5. **Certificates & secrets > New client secret**: copy the secret **value**.
6. Set `CALENDAR_SYNC_MICROSOFT_CLIENT_ID` (Application (client) ID) and `CALENDAR_SYNC_MICROSOFT_CLIENT_SECRET`.

Use `CALENDAR_SYNC_MICROSOFT_TENANT=organizations` for work/school accounts only, `consumers` for personal accounts only, or your tenant ID for a single organization.

## API

All routes are under `/api/v1` and, except the OAuth callback, require the signed-in host.

| Method   | Path                                     | Description                                              |
| -------- | ---------------------------------------- | -------------------------------------------------------- |
| `GET`    | `/booking/calendars`                     | Providers with availability, connection state and errors |
| `POST`   | `/booking/calendars/{provider}/connect`  | Returns `{ url }` to start the OAuth authorization       |
| `GET`    | `/booking/calendars/{provider}/callback` | OAuth redirect target, returns to `/client?calendar=...` |
| `PATCH`  | `/booking/calendars/{provider}`          | Update `{ checkConflicts, addBookings }` (booleans)      |
| `DELETE` | `/booking/calendars/{provider}`          | Disconnect (and revoke Google access)                    |

`provider` is `google` or `microsoft`.
