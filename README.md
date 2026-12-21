# দর্জি মামা (Dorji Mama) — Tailor Shop Manager

A simple, mobile-friendly full-stack web app for a Bangladeshi tailoring shop.
One Node.js (Express) service serves the API and the React frontend. Data lives in Turso (libSQL).

## Features

- PIN login with an HttpOnly signed session cookie (all `/api/*` routes are protected except `/api/login` and `/api/health`).
- Automatic, idempotent database migrations on server start (`customers`, `measurement_profiles`, `orders`, `payments`).
- Dashboard: Today's Deliveries, In-Progress Orders, Total Due (৳), Today's Collected (৳).
- Fast customer search by name or phone.
- Measurement profiles for Bangladeshi garments (Panjabi, Kabli Set, Fatua, Shirt, Trouser, Pajama, Blazer, Salwar Kameez, Kurti, Blouse, Petticoat, Borka, Gown) with inches ⇄ cm toggle and Bangla hints.
- "Weight Unchanged" smart reuse: compares today's weight with the saved weight (±1.5 kg). Reuse is one click when unchanged; a warning asks for a fresh measurement when it changed.
- Order snapshot: measurements are copied into the order, so later profile edits never change past orders.
- Payments: record partial or final payments; `due_amount` is recalculated down to ৳0 and each payment is logged.
- Printable 80mm order slip (`window.print()`), good for thermal, A5 and A4 printers.
- One-click JSON backup of all tables (`GET /api/backup`).
- Optional "Seed Sample Data" button (manual only) with 3 customers and 4 orders.
- Clean loading states and automatic retries when the server is restarting or a proxy answers 502/503/504.

## Local development

```bash
cp .env.example .env      # then fill in the values
npm install
npm run dev:server        # API on http://127.0.0.1:3000
npm run dev               # Vite on http://127.0.0.1:5173 (proxies /api)
```

Production-style run:

```bash
npm run build             # type-check + build frontend into dist/
npm start                 # Express serves /api/* and dist/ with SPA fallback
```

## Deploy to Cloudflare Pages (no server needed)

The frontend builds to `dist/` and is served as static files. The `/api/*` backend runs as one Cloudflare Pages Function (`functions/api/[[path]].js` → `functions/_lib/api.js`), which uses the same Turso database and the same requests and responses as the local Express server. Data stays in Turso.

1. Push this project to GitHub (do **not** commit `.env`).
2. In the Cloudflare dashboard, open **Workers & Pages → Create → Pages → Connect to Git** and select the repository.
3. Use these build settings:
   - **Framework preset:** `Vite` (or None)
   - **Build command:** `npm run build`
   - **Build output directory:** `dist`

   The `functions/` folder is picked up automatically, and `public/_redirects` adds the SPA fallback for page routes.
4. Open **Settings → Variables and Secrets** (for Production) and add:

   | Key | Value |
   | --- | --- |
   | `TURSO_DATABASE_URL` | `libsql://<your-db>.turso.io` |
   | `TURSO_AUTH_TOKEN` | your Turso database token |
   | `ADMIN_PIN` | your 4–6 digit shop PIN |
   | `SESSION_SECRET` | a long random string (e.g. `openssl rand -hex 32`) |

   Do not set `PORT`, `HOST` or `NODE_ENV`. `ADMIN_PIN` and `SESSION_SECRET` are both required on Cloudflare.
5. Click **Save and Deploy**. When the build finishes, open `https://<project>.pages.dev` and log in with your PIN.

Notes:

- Tables are created automatically on the first API call. No manual migration step is needed.
- Turso credentials stay in the Pages Function and are never sent to the browser.
- The session cookie is `Secure` when the site is opened over HTTPS (Pages always uses HTTPS).
- To update: push a new commit to `main`; Cloudflare deploys it automatically.
- Free plan limits (Cloudflare Pages Functions): a daily request limit. A small shop stays far below it, and the app never sleeps.
- To test the Pages version locally: copy the four variables above into a `.dev.vars` file, run `npm run build`, then `npx wrangler pages dev dist` and open `http://127.0.0.1:8787`.
- The Express server (`server/`) and `Dockerfile` are kept for local development and self-hosting; Cloudflare Pages does not use them.

## API overview

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/health` | Public health check (also warms the database) |
| POST | `/api/login` | `{ pin }` → sets HttpOnly cookie, returns a Bearer token |
| POST | `/api/logout` | Clears the cookie |
| GET | `/api/dashboard?date=YYYY-MM-DD` | Dashboard numbers and lists |
| GET/POST | `/api/customers` | Search (`?q=`) and create customers |
| GET/PUT/DELETE | `/api/customers/:id` | Customer with profiles and orders |
| POST | `/api/customers/:id/profiles` | Add a measurement profile |
| PUT/DELETE | `/api/profiles/:id` | Edit or delete a measurement profile |
| GET/POST | `/api/orders` | List or create orders |
| GET/PUT/DELETE | `/api/orders/:id` | Order with payments; update status/amounts |
| POST | `/api/orders/:id/payments` | Record a payment |
| GET | `/api/backup` | Download all tables as JSON |
| POST | `/api/seed` | Load sample data (only if the database is empty) |

## Project structure

```
functions/
  api/[[path]].js  Cloudflare Pages Function for /api/*
  _lib/api.js      API routes for Workers runtime (WebCrypto + libsql web client)
  _lib/seed.js     Sample data for manual seeding (shared with the Express server)
server/
  index.js    Express app for local development: auth, routes, static frontend
  db.js       Turso client, query helpers, idempotent migrations
  seed.js     Sample data wrapper for the Express server
src/
  lib/        API client, garment presets, formatting, types
  components/ Layout, measurement inputs
  pages/      Login, Dashboard, Customers, CustomerDetail, NewOrder, OrderDetail, OrderSlip
dist/         Built frontend (generated by `npm run build`)
```
