# Customers and the stamp card

## How it works

- **Joining takes one thing: the phone number.** At the POS, the cashier types the customer's phone in
  the stamp card box. A new number joins with that order. No app, no password, no form.
- **Stamps are automatic.** Every cup in a stamp category (by default Black Coffee, White, Filtered Coffee and
  Cold Coffee) gets one stamp. **9 stamps = 1 free drink** by default. Both are set in
  **More → POS settings → Stamp card**.
- **Free drinks.** When the customer has one, the POS shows it, and each coffee in the order gets a
  **Free** button. The drink is free; add-ons (oat milk, extra shot) are still charged.
- **Bonus stamps.** Owner and managers can give +1/+2 at the POS, or any number with a note on the
  customer's page (**More → Customers & stamps**). **Double stamps today** is a switch on that page:
  every stamp drink sold that day gets 2 stamps, and it switches off by itself the next day.
- **Birthdays.** Customers add their birthday (day and month only) on their own page. On the day, they
  get one free drink for the week, shown at the POS with 🎂, and the managers get a notification so the
  team can wish them well. One message goes out only if the customer ticked "Send me one message on my
  birthday". Nothing else is sent unless they tick "offers".
- **The customer's own page.** After the sale, the cashier taps **Show their card (QR)** and the customer
  scans it with their phone camera. Their private page shows the stamp card, their receipts, their
  profile (name, birthday, language, messages) and **Delete my data**. If messages are set up they also
  get the link once by WhatsApp/SMS when they join, and can ask for it again at `/my`.
- **Refunds** take back the stamps of that order and give back a free drink it used.
- **Offline.** With no internet, the phone is saved with the order and the stamps are added when it is
  sent. Free drinks can only be used online (so a drink is never given twice).
- **Privacy (UAE PDPL).** Only owner and managers can see the customer list. Cashiers only see the
  customer at the POS. "Delete my data" removes the customer and their stamps; their receipts stay for VAT
  without their name or phone.

## Setup

1. **Database:** migration `0013_customers.sql` is applied automatically when merged (see
   [database-updates.md](database-updates.md)).
2. **Birthday job:** Vercel runs `/api/cron/birthdays` every day at 9:00 Dubai (`vercel.json`). Add
   `CRON_SECRET` (any long random text) in Vercel → Settings → Environment Variables, then redeploy.
3. **Messages (optional).** Without this, everything works and customers open their page from the QR code.
   To send the welcome link and birthday message by WhatsApp or SMS:
   - **Twilio WhatsApp** (recommended): create a Twilio account, register a WhatsApp Business sender
     for the cafe's number (needs a Meta Business account), and get three message templates approved
     (welcome, link, birthday; variables `{{1}}` = name, `{{2}}` = link). Then set in Vercel:
     `MESSAGE_PROVIDER=twilio`, `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`,
     `TWILIO_FROM=whatsapp:+9714XXXXXXX`, `TWILIO_TEMPLATE_WELCOME`, `TWILIO_TEMPLATE_LINK`,
     `TWILIO_TEMPLATE_BIRTHDAY` (the `HX…` Content SIDs).
   - **Twilio SMS:** in the UAE, SMS to customers needs a registered sender ID (e.g. "CUPS"), which
     Twilio applies for. Set `TWILIO_FROM` to that sender ID and leave the template variables out.
   - **Any other provider:** `MESSAGE_PROVIDER=webhook` and `MESSAGE_WEBHOOK_URL`: the app POSTs
     `{to, kind, text, name, link, locale}` as JSON (works with Make, Zapier, or a WhatsApp provider's API).
