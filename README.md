<div align="center">
    <a href="https://webrtc.mirotalk.com" target="_blank">
        <img src="frontend/Images/mirotalk-icon.png">
    </a>
</div>

<h1 align="center">MiroTalk WEB - Open Source Self-Hosted WebRTC SaaS & Meeting Scheduler</h1>

<p align="center">
<strong>Self-hosted, open-source WebRTC platform for scheduling and managing video meetings across MiroTalk instances.</strong>
</p>

<br />

<div align="center">

[![GitHub Stars](https://img.shields.io/github/stars/miroslavpejic85/mirotalkwebrtc?style=social)](https://github.com/miroslavpejic85/mirotalkwebrtc/stargazers)
[![GitHub Forks](https://img.shields.io/github/forks/miroslavpejic85/mirotalkwebrtc?style=social)](https://github.com/miroslavpejic85/mirotalkwebrtc/network/members)

<a href="https://choosealicense.com/licenses/agpl-3.0/">![License: AGPLv3](https://img.shields.io/badge/License-AGPLv3_Open_Source-blue.svg)</a>
<a href="https://hub.docker.com/r/mirotalk/webrtc">![Docker Pulls](https://img.shields.io/docker/pulls/mirotalk/webrtc)</a>
<a href="https://github.com/miroslavpejic85/mirotalkwebrtc/commits/main">![Last Commit](https://img.shields.io/github/last-commit/miroslavpejic85/mirotalkwebrtc)</a>
<a href="https://discord.gg/rgGYfeYW3N">![Discord](https://img.shields.io/badge/Discord-Community-5865F2?logo=discord&logoColor=white)</a>
<a href="https://www.linkedin.com/in/miroslav-pejic-976a07101/">![Author](https://img.shields.io/badge/Author-Miroslav_Pejic-brightgreen.svg)</a>

</div>

<br />

<p align="center"><strong>MiroTalk WEB</strong> is a <strong>self-hosted, open-source</strong> platform for <strong>scheduling, managing, and organizing WebRTC video meeting rooms</strong>. It provides a personal dashboard where users can create accounts, schedule meetings for any <a href="https://docs.mirotalk.com/overview/" target="_blank">MiroTalk</a> version, and send invitations via email or shareable links.</p>

<p align="center">
    <a href="https://webrtc.mirotalk.com">Try Live Demo</a> · <a href="https://docs.mirotalk.com/mirotalk-web/self-hosting/">Documentation</a> · <a href="https://discord.gg/rgGYfeYW3N">Discord</a> · <a href="https://github.com/sponsors/miroslavpejic85">Sponsor</a>
</p>

---

<p align="center">
<code>Username</code>: demo · <code>Email</code>: demo@gmail.com · <code>Password</code>: Demo@123
</p>

---

<br />

<p align="center">
    <a href="https://webrtc.mirotalk.com">
        <img src="./frontend/Images/web.png" alt="MiroTalk WEB - WebRTC Meeting Rooms">
    </a>
</p>

<hr />

<br />

<details open>
<summary>⚡ Quick start</summary>

<br/>

**Start in a few commands:**

```bash
git clone https://github.com/miroslavpejic85/mirotalkwebrtc.git
cd mirotalkwebrtc
npm run env        # create .env with random secrets
cp backend/config.template.js backend/config.js
npm install
npm run mongo:up   # start local MongoDB via Docker
npm start
```

Open [http://localhost:9000](http://localhost:9000) - done!

> **Admin account:** set `ADMIN_EMAIL` and `ADMIN_USERNAME` in `.env`, restart, then sign up with those values and `ADMIN_PASSWORD`.

> **Note:** For cloud MongoDB (e.g. [MongoDB Atlas](https://www.mongodb.com/)), update the credentials in `.env` instead of running `npm run mongo:up`.

</details>

<details>
<summary>🐳 Docker</summary>

<br/>

![docker](./frontend/Images/docker.png)

**Prerequisites:** Install [Docker Engine](https://docs.docker.com/engine/install/) and [Docker Compose](https://docs.docker.com/compose/install/) - Image available on [Docker Hub](https://hub.docker.com/r/mirotalk/webrtc)

```bash
git clone https://github.com/miroslavpejic85/mirotalkwebrtc.git
cd mirotalkwebrtc
sh scripts/create-env.sh   # create .env with random secrets
cp backend/config.template.js backend/config.js
cp docker-compose.template.yml docker-compose.yml
docker-compose pull    # optional: pull official image
docker-compose up      # add -d to run in background
```

Open [http://localhost:9000](http://localhost:9000) - done!

> **Admin account:** set `ADMIN_EMAIL` and `ADMIN_USERNAME` in `.env`, restart, then sign up with those values and `ADMIN_PASSWORD`.

> **Note:** Edit `.env`, `backend/config.js`, and `docker-compose.yml` to customize your setup.

</details>

<details>
<summary>📚 Documentation</summary>

<br/>

For detailed guides and references, visit the **[official documentation](https://docs.mirotalk.com)**:

- [About](https://docs.mirotalk.com/mirotalk-web/)
- [Self-Hosting Guide](https://docs.mirotalk.com/mirotalk-web/self-hosting/)
- [Stripe integration](https://docs.mirotalk.com/mirotalk-web/stripe/)
- [Calendar sync](https://docs.mirotalk.com/mirotalk-web/calendar-sync/)
- [Webhooks](https://docs.mirotalk.com/mirotalk-web/webhooks/)
- [Localization](https://docs.mirotalk.com/mirotalk-web/i18n/)
- [Automation-scripts](https://docs.mirotalk.com/scripts/about/)
- [Configurations](https://docs.mirotalk.com/mirotalk-web/configurations/)
- [Integration](https://docs.mirotalk.com/mirotalk-web/integration/)
- [REST API Documentation](https://docs.mirotalk.com/mirotalk-web/api/)
- [Ngrok](https://docs.mirotalk.com/mirotalk-web/ngrok/)

</details>

<details open>
<summary>💳 SaaS Mode (Paid Subscriptions)</summary>

<br/>

![stripe](./frontend/Images/stripe.gif)

`MiroTalk WEB` can run as a paid **SaaS** platform powered by [Stripe](https://stripe.com). Enable it with `SAAS=true` in your `.env`.

- **`SAAS=false` (default):** the application behaves exactly as the open-source self-hosted version - no subscriptions, no payment gating.
- **`SAAS=true`:** registered users (excluding demo and admin accounts) must hold an active subscription to create/manage rooms and join meetings. Three plans are offered out of the box:
    - **Monthly** - recurring Stripe subscription.
    - **Annual** - recurring yearly Stripe subscription.
    - **Lifetime** - one-time Stripe payment.

For full setup, environment variables, Stripe configuration, webhooks, and local testing, see the **[Stripe guide](https://docs.mirotalk.com/mirotalk-web/stripe/)**.

</details>

<details open>
<summary>📅 Calendar Sync (Google & Outlook)</summary>

<br/>

Hosts can connect **Google Calendar** and **Outlook (Microsoft 365)** from **Availability > Calendar sync**:

- **Check for conflicts:** busy times in the connected calendar are hidden from the public booking page.
- **Add new bookings:** every confirmed booking is added to the connected calendar and removed again when it is canceled.

It is optional and enabled per provider through `CALENDAR_SYNC_*` in your `.env`. See the **[calendar sync guide](https://docs.mirotalk.com/mirotalk-web/calendar-sync/)** for setup.

</details>

<details open>
<summary>🎟️ Event Registration</summary>

<br/>

Every event has a public page. Turn on **Require registration** in **Events** to know who is coming:

- **Private join link:** only people who register get it, by email, with a calendar invitation and a cancel link.
- **Seats:** set an optional limit; registration closes when the event is full.
- **Reminders:** sent 24 hours and 1 hour before. Attendees are also told when the event moves or is canceled.
- **Attendee list:** see who registered, remove someone, or export the list as CSV.
  [mirotalkdocs] - docs(mirotalk-web): update script with backup and migrations- **Questions for guests:** ask up to 5 questions, such as company or phone, as text or a list of choices. Meeting types in **Availability** have them too.

It needs `EMAIL_INVITATION_SERVER_SIDE=true` and the `EMAIL_*` settings in your `.env`. An event accepts up to `EMAIL_INVITATION_DAILY_CAP_PER_USER` people (500 by default).

</details>

<details open>
<summary>🔗 Webhooks</summary>

<br/>

Send new bookings and event registrations, with the guests' answers, to **Zapier**, **Make**, **n8n**, your CRM or your own server. Add an address in **Settings > Webhooks**, choose what to send and try it with **Send test**. Requests are signed, and repeated for about 9 hours if the other server is down.

See the **[webhooks guide](https://docs.mirotalk.com/mirotalk-web/webhooks/)** for the data format and the signature check.

</details>

---

<details>
<summary>🌍 Languages</summary>

<br/>

The interface is available in **English**, **Spanish**, **French**, **German**, **Italian**, **Portuguese**, **Arabic** (right-to-left), **Hindi**, **Simplified Chinese**, **Russian**, **Japanese**, **Indonesian**, **Turkish** and **Korean**. It follows the browser language, and each user can pick another one in the page header or in **Settings > Language**.

See the **[localization guide](https://docs.mirotalk.com/mirotalk-web/i18n/)** to change a text or add a language.

</details>

> [!WARNING]
> **Commercial license required**
>
> Running `MiroTalk WEB` in SaaS mode (i.e. reselling access or operating it as a paid service) requires an **Extended** license. See the **[MiroTalk WEB license](https://docs.mirotalk.com/sites/web/)** for details.

> [!TIP]
> **Recommended for production: [Netcup Root Server](https://www.netcup.com/en/?ref=309627)**. Dedicated CPU cores, plenty of RAM, and fast storage at the best price-to-performance. It's our top pick for running MiroTalk in production.

<details open>
<summary>☁️ Recommended Hosting Providers</summary>

<br/>

| Provider                                                                                                                         | Why we recommend it                                                                                                                                                                                                                             |
| -------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| <a href="https://www.netcup.com/en/?ref=309627"><img src="frontend/Images/netcup.png" alt="Netcup" width="200"></a>              | **[Netcup](https://www.netcup.com/en/?ref=309627)**<br />⭐ **Recommended for production.** Dedicated root servers with the best price-to-performance, powerful and reliable.<br />**[⭐ Get Netcup →](https://www.netcup.com/en/?ref=309627)** |
| <a href="https://www.hetzner.com"><img src="frontend/Images/hetzner.png" alt="Hetzner" width="200"></a>                          | **[Hetzner](https://www.hetzner.com/cloud)**<br />High-performance cloud servers and dedicated root servers with top-tier reliability. Powers our live demo.                                                                                    |
| <a href="https://hostinger.com/?REFERRALCODE=MIROTALK"><img src="frontend/Images/hostinger.png" alt="Hostinger" width="200"></a> | **[Hostinger](https://hostinger.com/?REFERRALCODE=MIROTALK)**<br />Fast, reliable hosting with 24/7 support and great performance.                                                                                                              |

To set up your own instance of `MiroTalk WEB` on a dedicated cloud server, please refer to our comprehensive [self-hosting documentation](https://docs.mirotalk.com/mirotalk-web/self-hosting/).

</details>

<details>
<summary>🤝 Contributing</summary>

<br/>

Contributions are welcome and greatly appreciated! Whether it's bug fixes, features, or documentation - every contribution helps.

1. Fork the repository
2. Create your feature branch
3. Submit a pull request

Have questions? Join our [Discord community](https://discord.gg/rgGYfeYW3N)!

</details>

<details>
<summary>📄 License</summary>

<br/>

[![AGPLv3](./frontend/Images/AGPLv3.png)](LICENSE)

MiroTalk WEB is free and open-source under the terms of AGPLv3 (GNU Affero General Public License v3.0). Please `respect the license conditions`, In particular `modifications need to be free as well and made available to the public`. Get a quick overview of the license at [Choose an open source license](https://choosealicense.com/licenses/agpl-3.0/).

To obtain a [MiroTalk WEB license](https://docs.mirotalk.com/license/licensing-options/) with terms different from the AGPLv3, you can conveniently make your [purchase on CodeCanyon](https://codecanyon.net/item/a-selfhosted-mirotalks-webrtc-rooms-scheduler-server/42643313). This allows you to tailor the licensing conditions to better suit your specific requirements.

</details>

<details open>
<summary>❤️ Support the project</summary>

<br/>

Do you find MiroTalk WEB indispensable for your needs? Join us in supporting this transformative project by [becoming a backer or sponsor](https://github.com/sponsors/miroslavpejic85). By doing so, not only will your logo prominently feature here, but you'll also drive the growth and sustainability of MiroTalk WEB. Your support is vital in ensuring that this valuable platform continues to thrive and remain accessible for all. Make an impact – back MiroTalk WEB today and be part of this exciting journey!

</details>

---

<p align="center">🌐 Explore the full MiroTalk suite (SFU, P2P, RND, BRO, C2C, WEB, CME, LK, ADM) → <a href="https://docs.mirotalk.com/sites/overview/"><strong>Overview</strong></a> · <a href="https://docs.mirotalk.com/sites/projects/"><strong>Which one should I choose?</strong></a></p>

---

<p align="center">
  Built with ❤️ by <a href="https://www.linkedin.com/in/miroslav-pejic-976a07101/">Miroslav</a> and the open-source community
</p>
