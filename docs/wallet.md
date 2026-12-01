# Wallet stamp card (Apple Wallet and Google Wallet)

Customers open their card page (the QR at the POS, or their link) and tap **Add to Apple Wallet**
or **Add to Google Wallet**. The card shows a row of cups (one per stamp), their free drinks, a
birthday gift when they have one, and a link to their receipts.

When the card changes, the phone updates by itself, usually within a minute:

| Change | Apple Wallet | Google Wallet |
| --- | --- | --- |
| New stamps | card updates, notification "Your card: 4 / 9 stamps" | card updates |
| Free drink earned | notification | notification |
| Birthday gift | notification | notification |
| A message (one customer, or all) | notification with the text | notification with the text |

## Setup (owner, once): POS settings > Wallet card

**Apple** (needs an Apple Developer account):
1. Enter the Team ID and Pass Type ID (developer.apple.com > Identifiers > Pass Type IDs).
2. Click **Make request file**, then **Download request file**. The app keeps the private key on the
   server; nobody copies keys or passwords.
3. At developer.apple.com > Certificates > **+** > **Pass Type ID Certificate**, pick the Pass Type ID,
   upload the request file, and download `pass.cer`. Upload it on the Wallet card page.

The certificate is valid for about a year. Apple emails before it expires: repeat steps 2 and 3.

**Google** (free):
1. Google Pay & Wallet Console: create an issuer account, and copy the Issuer ID.
2. Google Cloud console: create a service account, add a JSON key, and turn on the Google Wallet API.
3. In the Wallet console > Users, add the service account's email.
4. On the Wallet card page: Issuer ID + upload the JSON key, then **Save and connect**.

## How it works

- `supabase/migrations/0014_wallet.sql`: `wallet_config` (keys and certificates, server only),
  `wallet_registrations` (iPhones holding a card), and `customers.wallet_changed_at`, which a trigger
  moves when the stamps, name, birthday gift or message change.
- `/api/cron/wallet` runs every minute (vercel.json) and right after a sale: it sends changed cards
  (Apple push to each iPhone, Google Wallet API update). `wallet_due()` picks them.
- Apple's pass web service: `/api/wallet/apple/v1/...` (serial = customer id, auth token = the
  customer's private link token). Card file: `/api/wallet/pass/<token>`.
- Google: `/api/wallet/google/<token>` redirects to the signed "save" link. Cups picture:
  `/api/wallet/strip/<stamps>/<total>`.
- Environment variables, if set, override the database: `APPLE_TEAM_ID`, `APPLE_PASS_TYPE_ID`,
  `APPLE_PASS_CERT`, `APPLE_PASS_KEY`, `GOOGLE_WALLET_ISSUER_ID`, `GOOGLE_WALLET_SERVICE_ACCOUNT`.
