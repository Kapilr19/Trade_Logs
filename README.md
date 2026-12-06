# 📈 Trade Log — Mobile Website, PWA & Google Sheets Backend

A mobile-first **Trade Log** website & installable Progressive Web App (PWA) rebuilt from your `Trade Log.html` and `Trade Log.md` artifacts so **any user** on mobile or desktop can read, add, edit, delete, filter, and export trades stored in a shared **Google Sheet**.

---

## Project Files

- `index.html`, `styles.css`, `app.js` — Mobile-first responsive Trade Log website (card view on phones, table view on desktop, light/dark mode, auto SL/Points calculation, filters, CSV & JSON export).
- `config.js` — Optional pre-configured Google Apps Script URL so every user connects automatically without manual setup.
- `manifest.webmanifest`, `sw.js`, `icon-192.png`, `icon-512.png` — PWA support so users can install it to their Android/iOS home screen or package it into an `.apk`.
- `google-apps-script/Code.gs` — Google Apps Script backend that turns any Google Sheet into a shared multi-user database.

---

## Step 1: Connect Your Google Sheet (3 Minutes)

1. Go to [sheets.google.com](https://sheets.google.com) and create a new spreadsheet (for example, **Trade Log**).
2. In the menu, click **Extensions → Apps Script**.
3. Delete any sample code in `Code.gs`, copy everything from [`google-apps-script/Code.gs`](./google-apps-script/Code.gs), and paste it in.
4. Click **Save** (💾).
5. Click **Deploy → New deployment**:
   - Click the gear icon next to *Select type* → choose **Web app**.
   - **Execute as:** `Me`
   - **Who has access:** `Anyone`
   - Click **Deploy** and authorize permissions when Google prompts you.
6. Copy the **Web app URL** (it ends in `/exec`).
7. Paste that URL into `config.js`:
   ```js
   window.TRADE_LOG_CONFIG = {
     appsScriptUrl: "https://script.google.com/macros/s/YOUR_DEPLOYMENT_ID/exec",
     appTitle: "Trade Log"
   };
   ```
   *(You can also paste the URL directly inside the website's **⚙ Settings** modal without editing any files.)*

> **How it stores data:** The script automatically creates a `Trades` tab with columns:
> `id | side | entry | exit | pts | lot | pnl | strat | status | d1 | t1 | d2 | t2 | by | createdAt`

---

## Step 2: Host the Website for Other Users (Free)

Host the `trade-log/` folder on any static host (all free and HTTPS-ready):

- **Netlify Drop:** Go to [app.netlify.com/drop](https://app.netlify.com/drop) and drag-and-drop the `trade-log` folder. You get an instant shareable HTTPS link.
- **GitHub Pages:** Push the `trade-log` folder to a GitHub repo and enable **Settings → Pages**.
- **Cloudflare Pages / Vercel:** Upload or connect the folder for an instant HTTPS URL.

Once hosted, share the URL with anyone—every user can open it on their phone or PC, view all trades from your Google Sheet, and add/edit/delete trades.

---

## Step 3: Run on Mobile (2 Options)

### Option A: Install Directly as a Mobile App (PWA — Fastest)
- **Android (Chrome):** Open your hosted URL → tap the **Install App** banner (or Chrome menu `⋮` → **Add to Home screen / Install app**). It installs with an app icon and opens full-screen without a browser bar.
- **iPhone (Safari):** Open your hosted URL → tap **Share** (`↑`) → **Add to Home Screen**.

### Option B: Generate an Android `.apk` File (No Android Studio Needed)
Because this website includes a valid `manifest.webmanifest`, `sw.js`, and PNG icons:
1. Host the `trade-log` folder on an HTTPS URL (Step 2).
2. Open [pwabuilder.com](https://www.pwabuilder.com/) and paste your hosted URL.
3. Click **Package for stores → Android → Generate Package** to download an installable Android `.apk` (and `.aab` if you ever publish to Google Play).

*(If you later want to compile an APK locally on a machine with Node.js + Android Studio, you can wrap this `trade-log` folder with `@capacitor/core` and `@capacitor/android`.)*
