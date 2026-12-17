# DBS Chromo & Actual Spending Tracker (Cloudflare Workers + D1 PWA)

A private, mobile-first iPhone web app (PWA) hosted on your own **Cloudflare free tier** (Workers + D1 SQLite) with:

- **Tab 1 — DBS Chromo (Credit Card):** Tracks calendar-month spend toward the **S$500** minimum spend target, shows your **top 2 bonus categories (5% up to S$600/cat)**, and lets you mark each charge as **Own Spend** vs **Paid for Others** (with **Pending Payback / Paid Back ✓** tracking).
- **Tab 2 — Actual Spend (All Payment Methods):** Automatically combines **DBS Chromo (Own Spend only)** + **PayNow / Debit / Cash / Other Card** — excluding anything you paid for others — with an interactive **Category Pie Chart**, **6-Month Trend Chart**, and sorting.
- **Security:** All `/api/*` endpoints require either your signed `HttpOnly` session cookie (from `APP_PASSPHRASE`) or a separate `API_KEY` Bearer token. No bank logins or card numbers are ever stored.

---

## 1. Deploy to Cloudflare (Free Tier, ~5 Minutes)

Run these commands inside `chromo-tracker/`:

```bash
cd chromo-tracker
npm install
npx wrangler login
```

### Create your private D1 database
```bash
npx wrangler d1 create chromo-tracker-db
```
Copy the `database_id` printed by Wrangler and paste it into `wrangler.toml` (replacing `REPLACE_WITH_YOUR_D1_DATABASE_ID`).

### Initialize the database tables
```bash
npm run db:init:remote
```

### Set your 3 encrypted Cloudflare Secrets
Generate strong random strings for `SESSION_SECRET` and `API_KEY` (for example with `openssl rand -hex 32`):

```bash
npx wrangler secret put APP_PASSPHRASE   # Your personal unlock passphrase for the PWA
npx wrangler secret put SESSION_SECRET   # Paste output of: openssl rand -hex 32
npx wrangler secret put API_KEY          # Paste output of: openssl rand -hex 32 (save this for Shortcuts/Widget)
```

### Deploy
```bash
npm run deploy
```
Wrangler prints your live HTTPS URL:
`https://chromo-tracker.<your-subdomain>.workers.dev`

---

## 2. Install on Your iPhone (Full-Screen App)

1. Open `https://chromo-tracker.<your-subdomain>.workers.dev` in **Safari** on your iPhone.
2. Tap the **Share** button → **Add to Home Screen** → **Add**.
3. Open **Chromo** from your Home Screen and unlock once with your passphrase (stays signed in for 30 days via `HttpOnly` cookie).

---

## 3. Add a Home Screen / Lock Screen Widget

### Option A: Live Cashback Progress Widget (using free **Scriptable** app)
1. Install **Scriptable** from the App Store (free).
2. Create a new script, paste the contents of `scriptable/chromo-widget.js`, and fill in your `BASE_URL` and `API_KEY`.
3. Long-press your iPhone Home Screen → **`+`** → **Scriptable** (Medium or Small) → select your script.
4. Shows live **DBS Chromo spend / S$500 target**, progress bar, **Actual Spend**, and **Pending Reimbursements**. Tapping the widget jumps straight into **Quick Add (`/?add=1`)**!

### Option B: 1-Tap Quick-Add Button (Zero Extra Apps)
1. In Apple **Shortcuts**, create a 1-action shortcut: **Open URL** → `https://chromo-tracker.<your-subdomain>.workers.dev/?add=1`.
2. Add that Shortcut as a **Home Screen Widget**, **Lock Screen Widget**, or assign it to your iPhone **Action Button**.

---

## 4. Optional: Auto-Log Apple Pay Taps into the Web App

In your iOS **Shortcuts → Automation → Wallet** (when tapping your DBS Chromo card):
1. Add **Get Contents of URL**:
   - **URL:** `https://chromo-tracker.<your-subdomain>.workers.dev/api/transactions`
   - **Method:** `POST`
   - **Headers:**
     - `Authorization`: `Bearer YOUR_API_KEY`
     - `Content-Type`: `application/json`
   - **Request Body (JSON):**
     - `amount`: `Shortcut Input → Amount`
     - `merchant`: `Shortcut Input → Merchant`
     - `category`: `Dining` *(or your Dictionary / `Use Model` variable)*
     - `payment_method`: `DBS Chromo`
     - `is_own_spend`: `true`
     - `source`: `shortcut`
2. If you paid for someone else on that tap, just open the app later and tap **`✓ Own Spend`** on that row once to flip it to **`⇄ Paid for Others`**.

---

## 5. Run Locally & Tests

```bash
cp .dev.vars.example .dev.vars
npm run db:init:local
npm run dev
```

Run automated tests:
```bash
npm test
```
