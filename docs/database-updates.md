# Database updates, tests and crash alerts

## How a change goes live now

1. A pull request runs **Tests** on GitHub: app checks (prices, VAT, change, VAT return, profit and loss)
   and database checks on a throwaway copy of the database (orders, VAT, refunds, manager PIN, cash drawer).
2. When it is merged into `main`, the **Database update** workflow runs:
   1. the same tests again. If any fails, it stops and the live database is not touched;
   2. it lists the files in `supabase/migrations` the live database does not have yet;
   3. if there are any, it **backs up** the live database (roles, schema and all data) and keeps the
      backup for 30 days under that run's **Artifacts**;
   4. it applies the new files, each one all or nothing.
3. Vercel deploys the site as before. With **Deployment Checks** turned on (step 3 below), Vercel waits
   for the tests and the database update to pass before the new version goes live, so the new screens
   never run against an old database.

Nobody pastes SQL into Supabase any more. A new database change is just a new file in
`supabase/migrations`, numbered after the last one.

## One-time setup (Fahad)

### 1. The database connection (GitHub secret)

1. Supabase → project **cups-cafe** → **Connect** (top of the page).
2. Under **Connection string**, pick **Session pooler** (not "Direct connection": GitHub's computers
   can't reach that one). Copy the URI. It looks like
   `postgresql://postgres.xxxx:[YOUR-PASSWORD]@aws-1-ap-south-1.pooler.supabase.com:5432/postgres`.
3. Replace `[YOUR-PASSWORD]` with the database password. If you don't have it: Supabase → Project
   Settings → Database → **Reset database password** (the app is not affected; it uses API keys).
4. GitHub → `cups-app` → **Settings → Secrets and variables → Actions → New repository secret**.
   Name: `SUPABASE_DB_URL`, value: the full URI. Save.

### 2. First run

GitHub → **Actions → Database update → Run workflow** (branch `main`). The first run records the
updates pasted by hand (0001 to 0009 and 0011) as already done (it checks they are really there first),
then backs up and applies anything newer.

### 3. Vercel waits for the checks

Vercel → project **cups-app** → **Settings → Deployment Checks** → add the GitHub checks
**Back up and update the live database** (and the test checks if listed). Production then waits for
them before the new version goes live.

### 4. Crash alerts (optional outside alert)

Crash alerts appear in the owner's **Notifications** with no setup. To also get them on your phone,
add `ALERT_WEBHOOK_URL` in Vercel → Settings → Environment Variables (Production), then redeploy. It can be:

- a **Telegram** bot: `https://api.telegram.org/bot<TOKEN>/sendMessage?chat_id=<YOUR_CHAT_ID>`
  (create the bot with @BotFather, send it one message, then get your chat id from
  `https://api.telegram.org/bot<TOKEN>/getUpdates`);
- a **Slack** or **Discord** incoming webhook URL.

## If something goes wrong

- **Tests failed:** nothing was changed. Open the failed run to see which check failed.
- **An update failed:** that file was rolled back completely; earlier files in the same run stay applied.
  Fix the file in a new pull request; the next merge retries it.
- **Restore a backup:** download the artifact from the run, then (with the `SUPABASE_DB_URL` of an
  empty project) `psql "$URL" -f roles.sql -f schema.sql -f data.sql`. Supabase's own daily backups
  (Database → Backups) are also there for a full project restore.

## Running the checks on your own computer

```bash
npm test              # app checks
npx supabase db start # throwaway database (needs Docker)
npm run test:db       # database checks
```

Tests live in `tests/unit` (app) and `supabase/tests/database` (database). The platform price
cases appear in both, so the till and the database always agree on a price.
