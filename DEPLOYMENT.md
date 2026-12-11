# Deployment notes — HOTEL SECURITY COMMAND

## Live application

| Item | Value |
| --- | --- |
| URL | https://ehqn04lm9i.dev.onappjet.com |
| Branch | `appjet` |
| Build | `build-1797018910504-74be611f` (ready, 3/3 health probes) |
| Port | 3000 (Express serves the built SPA + `/api`) |
| Image | `node:26-alpine`, non-root user `10001` |

The first visitor sees the **first-run setup** screen. Create the Security Manager
account there, then add guards from **Team**.

## Data storage — read this before you invite guards

The container runs with the **embedded SQLite engine** by default, stored at
`/app/data/hotel-security.db` inside the container filesystem. That filesystem is
recreated on every redeploy, so accounts, attendance and reports would be lost.

For real, durable cloud data, connect Supabase Postgres (free tier):

1. Create a Supabase project and open **SQL Editor**, run `supabase/schema.sql`
   (creates the tables, relationships and Row Level Security policies).
2. Copy the **Session pooler** connection string (IPv4, port 5432).
3. In AppJet: **Settings → Environment variables** for this branch, add
   `SUPABASE_DB_URL` with that connection string.
4. If your project requires strict TLS, also add `SUPABASE_DB_CA_CERT` with the
   project CA certificate PEM.
5. Redeploy. The setup screen then shows "Supabase Postgres connected" and every
   record is stored in your cloud database.

Persistent AppJet disks and custom domains are Starter/Pro features ($5/month);
on the Free plan Postgres is the supported way to keep data durable.

## Environment variables

| Name | Required | Purpose |
| --- | --- | --- |
| `PORT` | provided by hosting | Server port (default 3000) |
| `SUPABASE_DB_URL` | recommended | Postgres/Supabase connection string |
| `SUPABASE_DB_CA_CERT` | optional | Trusted CA PEM for strict TLS |
| `SETUP_TOKEN` | optional | Extra secret required for first-run setup |
| `HOTEL_NAME` | optional | Hotel name shown in the interface |
| `HOTEL_TZ` | optional | IANA timezone used for duty dates (default Africa/Mogadishu) |
| `DB_FILE` | optional | Override the SQLite file path |

## Local development

```bash
npm install
npm run build        # build the SPA into dist/
npm start            # http://localhost:3000
npm test             # 36 API integration tests
npm run typecheck
```

## Android installation (PWA)

Open the live URL in Chrome on Android → menu → **Install app** / **Add to Home
screen**. The manifest, maskable icons and service worker are served by the same
Express process, so installation works as soon as the site is on HTTPS.

## Cloudflare

Not configured: it needs your own Cloudflare account (zone + API token) or the
dashboard's Pages/Workers import. The app is a single Express server with an API,
so it deploys as a Worker with a Node-compatible runtime or on Cloudflare
Tunnel in front of the AppJet URL. Share the account/token in Settings →
Environment variables and it can be wired up; until then the AppJet URL above is
the working public link.
