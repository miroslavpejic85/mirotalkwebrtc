# 💳 SaaS Mode (Stripe)

MiroTalk WebRTC can run in two modes, controlled by a single environment variable:

| `SAAS`            | Behavior                                                                                                |
| ----------------- | ------------------------------------------------------------------------------------------------------- |
| `false` (default) | Self-hosted mode. **No subscription checks, no Stripe.** The platform behaves exactly as it always has. |
| `true`            | Paid SaaS mode. Registered users must have an **active subscription** to use the platform.              |

When `SAAS=true`, **demo and admin accounts are always exempt** from payment checks, so you can keep administering the platform normally.

---

## 🧩 How it works

1. A logged-in user without an active subscription is redirected to **`/pricing`**, which shows their account status and
   the remaining steps. A visitor who picks a plan before having an account keeps that plan through sign-up, email
   confirmation (which signs them in, even on another device) and sign-in, and lands on `/pricing?plan=...` with it
   preselected. After confirming, the page and the follow-up email lead to `/pricing`, not to sign-in or the workspace;
   admin accounts need no plan, so they keep the sign-in email.
2. They choose a plan and are sent to **Stripe Checkout**.
3. After payment they return to the app, the subscription is activated, and they land directly in the dashboard (`/client`),
   where a one-time welcome confirms the active plan and offers to create their first room.
4. Renewals and cancellations are kept in sync through **Stripe webhooks**.

Signed-in users who open the home page (`/`) are sent straight to `/client` (and from there to `/pricing` if they have no
active plan); `/?signup=1` still shows the sign-up form so a demo visitor can create their own account.

With `SAAS=true`, the home page signup buttons read **Get started** instead of **Start free**, because there is no free tier.

The pricing page reads the amount and currency from the configured Stripe Price objects. Active customers see their
current plan instead of another purchase prompt, and duplicate subscriptions are rejected server-side.

Plan changes only move upward: Monthly can upgrade to Annual or Lifetime, Annual can upgrade to Lifetime, and Lifetime
cannot move back to a recurring plan. Monthly-to-Annual upgrades take effect immediately and Stripe invoices the prorated
difference. In Stripe Dashboard → Customer portal settings, keep subscription plan switching disabled so the general
billing portal remains limited to payment methods, invoices, and cancellation; plan upgrades are controlled by the app.

### Plans

| Plan         | Price        | Stripe type      | Access                                              |
| ------------ | ------------ | ---------------- | --------------------------------------------------- |
| **Monthly**  | `$9 / month` | Subscription     | While `subscriptionStatus = active` and not expired |
| **Annual**   | `$79 / year` | Subscription     | While `subscriptionStatus = active` and not expired |
| **Lifetime** | `$199 once`  | One-time payment | Permanent (`subscriptionExpiresAt = null`)          |

### Protected when `SAAS=true`

- The dashboard page `GET /client` → redirects to `/pricing` if no active subscription.
- Protected APIs return **HTTP 403**: room create/update/delete, room invitations, recurring invitations, SFU token generation, and SMS.
- Login, account, billing, and the pricing/checkout flow remain accessible.

### Conversion funnel (Umami events)

When Umami analytics is enabled (`UMAMI_ENABLED`), the sign-up and purchase steps are tracked as custom events, so you can
see where visitors drop off. Events carry only the plan name and simple flags, never personal data.

| Step                   | Event                                                                                     |
| ---------------------- | ----------------------------------------------------------------------------------------- |
| Pricing page opened    | `pricing-viewed` (`visitor`, `plan`, `hasActivePlan`)                                     |
| Plan picked signed out | `checkout-account-required` (`plan`, `demo`)                                              |
| Sign-up                | `signup-submitted`, `signup-confirmation-sent`, `signup-completed`, `signup-email-exists` |
| Confirmation email     | `signup-confirmation-resent`, `email-confirmation` (`status`, `plan`)                     |
| Sign-in                | `signin-completed`, `signin-failed`, `demo-started`                                       |
| Checkout               | `checkout-started` (`plan`), `checkout-canceled` (`plan`), `checkout-activation-delayed`  |
| Paid                   | `plan-activated` (`plan`)                                                                 |

### Activation is webhook-independent

After checkout, the success page calls `GET /api/v1/stripe/verify?session_id=...`, which activates the subscription immediately from the Checkout Session. The webhook is still used to keep renewals/cancellations in sync, but activation does **not** depend on the webhook arriving first (helpful in local dev).

When paid access is activated, MiroTalk sends one transactional email confirming the plan and renewal date (or no
recurring charges for Lifetime) with a link to the dashboard. Stripe remains responsible for receipts and payment
notifications. The Checkout Session or subscription ID prevents the verification fallback and webhook from sending the
same activation message twice.

### Administrator subscription notifications

Set `SAAS_ADMIN_EMAIL_NOTIFICATIONS=true`, `ADMIN_EMAIL`, and SMTP settings (`EMAIL_HOST`, `EMAIL_PORT`,
`EMAIL_USERNAME`, `EMAIL_PASSWORD`, `EMAIL_FROM`) in `.env`, then restart. Notifications are off by default.

- `customer.subscription.created` sends the administrator a **new subscription** email for Monthly/Annual plans.
  It includes the actual Stripe status: creation is not necessarily successful payment (for example, `incomplete`).
- `customer.subscription.deleted` sends a **subscription ended** email. For end-of-period cancellation,
  this arrives when the subscription ends, not when the customer schedules cancellation.
- Monthly-to-Annual upgrades send a **subscription upgraded** email directly from the app's upgrade flow.
  `customer.subscription.updated` also sends this notification when its previous items show a Monthly price
  changing to the configured Annual price. Routine renewals, status changes, and scheduled cancellations do not
  send upgrade emails. The app and webhook share a notification key, so they do not send duplicate upgrade emails.

Emails include customer, plan, dates, and a Stripe link; test-mode messages are labeled. Lifetime purchases and
customer cancellation emails aren't included; the existing activation email is unchanged. Duplicate webhook events
are suppressed, and SMTP failures can be retried by Stripe. Delivery isn't exactly-once if the app crashes while
sending.

---

## ⚙️ Environment variables

Add these to your `.env` (see `.env.template`):

```bash
SAAS=true                          # master switch: true | false
STRIPE_SECRET_KEY=sk_...           # Stripe secret key (sk_live_... / sk_test_...)
STRIPE_PUBLISHABLE_KEY=pk_...      # Stripe publishable key (pk_live_... / pk_test_...)
STRIPE_WEBHOOK_SECRET=whsec_...    # Signing secret of your webhook endpoint
STRIPE_MONTHLY_PRICE_ID=price_...  # Price ID of the $9/month recurring price
STRIPE_YEARLY_PRICE_ID=price_...   # Price ID of the $79/year recurring price
STRIPE_LIFETIME_PRICE_ID=price_... # Price ID of the $199 one-time price
STRIPE_PROMO_ACTIVE=false          # Show a promotion badge on the pricing page
STRIPE_PROMO_TEXT=Save 20%         # Text displayed inside the promotion badge
STRIPE_ALLOW_PROMOTION_CODES=true  # Show the "Add promotion code" field in Stripe Checkout (default: true)
STRIPE_TAX_ID_COLLECTION=false     # Collect billing address + business tax ID (VAT) in Checkout (default: false)
```

Promotion codes are created in Stripe Dashboard → Product catalog → Coupons; Checkout validates them, and the app needs no
extra setup. With `STRIPE_TAX_ID_COLLECTION=true`, Checkout requires a billing address and lets business customers add a
tax ID; Stripe then updates the customer's name and address from the Checkout details.

The regular comparison prices are configured in `SAAS.promo.regularPrices` in `backend/config.js`. They are display
only; the active Stripe Price IDs remain the source of truth for the promotional amounts charged at checkout. A regular
price is shown (struck through) only when it is higher than the live Stripe price, and the promotion badge is hidden when
regular prices are configured but none of them is higher, so the page never advertises a saving that does not exist.

> ⚠️ Only `STRIPE_PUBLISHABLE_KEY`, the price IDs, and promotion settings are exposed to the frontend. The **secret key** and **webhook secret** are read server-side only and are never sent to the browser.

| Variable                   | Where to find it in Stripe                               |
| -------------------------- | -------------------------------------------------------- |
| `STRIPE_SECRET_KEY`        | Developers → API keys → _Secret key_                     |
| `STRIPE_PUBLISHABLE_KEY`   | Developers → API keys → _Publishable key_                |
| `STRIPE_WEBHOOK_SECRET`    | Developers → Webhooks → your endpoint → _Signing secret_ |
| `STRIPE_MONTHLY_PRICE_ID`  | Product catalog → your monthly product → _Price ID_      |
| `STRIPE_YEARLY_PRICE_ID`   | Product catalog → your annual product → _Price ID_       |
| `STRIPE_LIFETIME_PRICE_ID` | Product catalog → your lifetime product → _Price ID_     |

> **Changing prices:** Stripe prices are immutable, so a new price has a new ID. Existing subscribers stay on their old price, and the plan is detected from the Price ID. Keep the old IDs in `STRIPE_LEGACY_MONTHLY_PRICE_IDS`, `STRIPE_LEGACY_YEARLY_PRICE_IDS` or `STRIPE_LEGACY_LIFETIME_PRICE_IDS` (comma-separated) so they are still recognized. New checkouts always use the current `STRIPE_*_PRICE_ID`.

---

## 🛠️ One-time Stripe setup

1. Create three prices in the Stripe Dashboard (they may belong to one product or separate products):
    - _Monthly_ → recurring price `$9 / month` → copy its **Price ID** into `STRIPE_MONTHLY_PRICE_ID`.
    - _Annual_ → recurring price `$79 / year` → copy its **Price ID** into `STRIPE_YEARLY_PRICE_ID`.
    - _Lifetime_ → one-time price `$199` → copy its **Price ID** into `STRIPE_LIFETIME_PRICE_ID`.
2. Copy your **API keys** into `STRIPE_SECRET_KEY` and `STRIPE_PUBLISHABLE_KEY`.
3. Configure the **webhook** (see below) and copy its signing secret into `STRIPE_WEBHOOK_SECRET`.
4. (Recommended) Run the database migration to backfill subscription fields:
    ```bash
    cd database
    npx migrate-mongo up
    ```
5. Set `SAAS=true` and restart the app.

Stripe Payment Links are not required. The application creates a customer-specific Checkout Session for the selected
Price ID and uses its metadata to activate the correct plan.

### Webhook endpoint

```
POST {SERVER_URL}/api/stripe/webhook
```

Subscribe to at least these events:

- `checkout.session.completed`
- `customer.subscription.created`
- `customer.subscription.updated`
- `customer.subscription.deleted`
- `charge.refunded`
- `charge.dispute.created`
- `charge.dispute.closed`

---

## 🧪 Development / testing

Use Stripe **test mode** (keys starting with `sk_test_` / `pk_test_`).

1. Set the test keys and price IDs in `.env`, with `SAAS=true`.
2. Forward webhooks to your local server with the Stripe CLI:
    ```bash
    stripe login
    stripe listen --forward-to localhost:9002/api/stripe/webhook
    ```
    The CLI prints a `whsec_...` signing secret — put it in `STRIPE_WEBHOOK_SECRET` and restart the app.
3. Start the app:
    ```bash
    npm start
    ```
4. Log in as a normal (non-admin, non-demo) user, go to **`/pricing`**, and pay with a test card:
    - Card: `4242 4242 4242 4242`
    - Expiry: any future date · CVC: any 3 digits · ZIP: any
5. Verify the flow:
    - Lifetime → `subscriptionType = lifetime`, permanent access.
    - Monthly → `subscriptionType = monthly`, renewal date shown in **Account → Billing**.
    - Annual → `subscriptionType = yearly`, annual renewal date shown in **Account → Billing**.
    - Upgrade Monthly to Annual → the existing subscription changes to Annual and the prorated difference is invoiced.
    - Cancel via **Manage Subscription** (Stripe Billing Portal) → the account shows **Cancels on** while access remains
      available through the paid period, then `/client` redirects to `/pricing` after expiration.
    - Upgrade Monthly to Lifetime → the recurring subscription is canceled automatically after Lifetime payment activates.

> 💡 To test admin/demo bypass, log in with the `ADMIN_*` or `USER_DEMO_*` credentials — they always have full access regardless of subscription.

---

## 🚀 Production

1. Switch to **live** keys (`sk_live_` / `pk_live_`) and live Price IDs.
2. Create a live webhook endpoint pointing at `{SERVER_URL}/api/stripe/webhook` and use its live signing secret in `STRIPE_WEBHOOK_SECRET`.
3. Run the migration (`npx migrate-mongo up`) before enabling `SAAS=true`.
4. Set `SAAS=true` and deploy/restart.

### Notes

- The migration is **recommended but not strictly required**: missing subscription fields are treated as "no active subscription", so existing users are safely gated until they subscribe.
- Switching back to `SAAS=false` instantly disables all subscription checks — useful for self-hosted installs.
