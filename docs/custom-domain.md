# The app's address

The app lives at **https://app.cupscafe.ae**. The old address, https://cups-app-omega.vercel.app,
keeps working for good, on purpose, and is not redirected.

## Which address the app hands out

`siteUrl()` in `src/lib/messaging.ts` is the main address for every new link: table QR cards,
customer links in messages, new Wallet cards, Google Wallet images and the Ziina webhook. It is
`SITE_URL` when set, else Vercel's production domain (`VERCEL_PROJECT_PRODUCTION_URL`, which is the
custom domain once one is added), else the request's own host. Preview deployments use their own.

`hereUrl()` is the address the current request came in on, for links that must not move:

- **Apple Wallet updates.** A pass keeps the update address it was made with, so passes saved from
  the old address keep updating through it; new passes use app.cupscafe.ae.
- **Ziina return pages.** A customer paying from a table page comes back to the same address, where
  their basket and order tracking are. Old printed QR cards keep working.

## Why the old address is not redirected

- The POS keeps unsent offline sales and printer settings in the browser, per address. A redirect
  would hide them on the till.
- Sign-ins are per address, so staff would be signed out mid-shift.
- Wallet devices and Ziina's webhook call the old address with POST requests, which do not
  survive a redirect.

Move each device yourself when convenient: open app.cupscafe.ae, sign in, and on the till only
after the POS shows no sales waiting to send. Installed home-screen apps must be added again from
the new address.

## Ziina payment box (embedded checkout)

Ziina approves the payment box per domain. `ZIINA_EMBED` lists the approved domains
(`ZIINA_EMBED=app.cupscafe.ae`, comma-separated for more) or is `true` for every address. On any
other address customers go to Ziina's own page and come back, as before.
