# Keino — Rheumatology EHR Demo

Your Keino prototype, now running on a real backend so data can be saved. Three
portable pieces:

- **Front-end** — your Keino interface (`public/index.html`, a copy of
  `EHR-v2-working.html`) plus `public/keino-data.js`, a small layer that connects
  the Patient Registration screen to the server.
- **Backend** — a small Node/Express server (`server.js`) with a JSON API.
- **Database** — Postgres, storing each patient as a flexible JSON record.

Everything is containerized with **Docker**, so the exact same setup runs on your
laptop and on DigitalOcean with no rewrites.

**What's wired so far:** Patient Registration → Demographics.

- **Edit existing:** open a patient, click **Edit Chart**, change fields, click
  **Save Chart** — it writes to the database and survives a reload.
- **New patient:** click **+ New Patient**, fill in the demographics, **Save Chart**
  — it's assigned an id and MRN, saved to the database, and added to the patient
  search list (🔍 Find Patient). It comes back after a reload too.

The **Current Insurance** panel is now editable too (payer, plan name, member ID,
group, plan type, effective date, copay, customer service, distribution) and saves
with the patient record.

**Therapy History** is also wired (`public/keino-therapy.js`): **+ Add Therapy
Episode** opens a real form (drug, dose, distribution, dates, outcome, reason,
payer, infusion count), and each row in the detail table has ✎ edit and ✕ delete
buttons. Changes re-draw the timeline and save to the database immediately. The
timeline axis is rolling: it sizes itself to each patient's actual episodes and
today's real date (minimum 6-year window; labels thin out on very long histories).

**Copay Assistance** is wired too (`public/keino-copay.js`): the program form loads
with each patient, and **💾 Save Copay Program** / **Remove enrollment** buttons
write it to the patient record in the database.

**PA Dashboard** is wired (`public/keino-pa.js` + a generic `/api/store` API):
the prior-auth list and authorization threads load from the database, and a
background watcher saves them automatically within ~2 seconds of any change
(status updates, ready-to-schedule toggles, thread events).

**Infusion suite, Messaging, Inventory, Billing/Claims, and Admin Users** are
wired the same way (`public/keino-sync.js`): the chair schedule, all messages
(sends, replies, read/unread state), drug inventory (receive/transfer counts
and lots), claims, balances, payment plans, recent transactions, and the user
list all load from the database and auto-save within ~2 seconds of any change.

> ⚠️ **Demo only — do not enter real patient data.** Hardening this for real PHI
> (a signed business agreement with the host, encryption, login/audit logging) is a
> separate step to take before any real use.

---

## Part 1 — Run it on your laptop

### Option A — with Docker (recommended, mirrors the cloud)

1. Install **Docker Desktop** (free) from docker.com and open it.
2. In a terminal, go into this folder and run:

   ```
   docker compose up
   ```

3. Open **http://localhost:8080** in your browser. Add a patient — it saves to the
   Postgres database running in Docker.
4. Stop it with `Ctrl+C`.

That's the whole stack (app + database) running together.

### Option B — without Docker

You'd need your own Postgres installed, then:

```
cp .env.example .env        # edit DATABASE_URL to point at your Postgres
npm install
npm start
```

Docker (Option A) is simpler — it sets the database up for you.

---

## Part 2 — Put the code on GitHub

GitHub stores your code and is what DigitalOcean deploys *from*. You only do this
setup once.

1. Create a free account at **github.com**.
2. Create a new **empty** repository named `keino-demo` (no README — this folder
   already has one).
3. In a terminal inside this folder, run (replace `YOUR_USERNAME`):

   ```
   git init
   git add .
   git commit -m "Initial Keino demo"
   git branch -M main
   git remote add origin https://github.com/YOUR_USERNAME/keino-demo.git
   git push -u origin main
   ```

Your code is now on GitHub. (`node_modules` and `.env` are excluded automatically by
`.gitignore`.)

---

## Part 3 — Deploy to DigitalOcean App Platform

This is the managed route: DigitalOcean runs the app and the database for you, and
redeploys automatically whenever you push new code.

1. Create an account at **digitalocean.com**.
2. In the top bar, click **Create → Apps**.
3. Choose **GitHub** as the source, authorize DigitalOcean, and select your
   `keino-demo` repository and the `main` branch. Leave **Autodeploy** on.
4. DigitalOcean detects the `Dockerfile` and configures a web service. When asked,
   set:
   - **HTTP port:** `8080`
   - **Health check path:** `/health`
5. Add the database: click **Add Resource → Database**, choose **Dev Database**
   (the cheap demo tier), engine **PostgreSQL**. Name it `db`.
6. Connect the app to the database. Open your **web service → Settings →
   Environment Variables** and add:
   - **Key:** `DATABASE_URL`
   - **Value:** `${db.DATABASE_URL}`

   This tells the app to use the database you just created. (App Platform fills in
   the real connection string for you.)
7. Click **Create Resources / Deploy**. First build takes a few minutes.
8. When it finishes, DigitalOcean gives you a live URL like
   `https://keino-demo-xxxxx.ondigitalocean.app`. Open it — the demo is live with a
   real database behind it.

> **Shortcut:** instead of steps 4–6 you can use the included `.do/app.yaml`. In the
> create flow choose **"Edit your app spec"** and paste it in (change the `repo:`
> line to your GitHub username first). It encodes the port, health check, the
> `DATABASE_URL` binding, and the dev database in one place.

---

## Part 4 — The edit-and-update loop

This is how you turn the demo into a more practical, accurate version:

1. Edit any file (e.g. add fields to `public/index.html`, change logic in
   `server.js`, or columns in `db.js`).
2. Save, then push:

   ```
   git add .
   git commit -m "describe your change"
   git push
   ```

3. DigitalOcean automatically rebuilds and redeploys. Your live URL updates in a
   minute or two.

Test locally with `docker compose up` first whenever you can — it's faster than
waiting on a deploy.

---

## What things cost (demo scale)

- **App Platform basic service:** ~$5/month.
- **Dev database:** a few dollars/month.
- You can pause or destroy the app anytime to stop charges.

(Prices change — confirm current numbers in the DigitalOcean dashboard.)

---

## Project layout

```
keino-demo/
├─ public/            # the front-end
│  ├─ index.html      # your Keino UI (copy of EHR-v2-working.html)
│  ├─ keino-data.js   # connects Registration save/load to the server
│  ├─ keino-therapy.js # Therapy History add/edit/delete + save
│  ├─ keino-copay.js   # Copay Assistance program load/save
│  ├─ keino-pa.js      # PA Dashboard auto-persistence (watcher)
│  └─ keino-sync.js    # Auto-persistence: infusion, messaging, inventory, billing, users
├─ server.js          # the API (/api/patients, /api/store, /health)
├─ db.js              # database connection + table setup
├─ schema.sql         # readable copy of the data model
├─ Dockerfile         # builds the portable container image
├─ docker-compose.yml # runs app + Postgres locally
├─ .do/app.yaml       # DigitalOcean deployment spec
├─ .env.example       # template for running without Docker
└─ package.json
```
