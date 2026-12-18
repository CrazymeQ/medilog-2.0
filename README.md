# MediLog 2.0 — MVP

AI-first, patient-owned **Sovereign Health Vault** for the Indian patient:
digitise a medical document, get a structured clinical record, and view it on a
searchable timeline.

This is the MVP build, delivered in **7 phases** (one phase at a time).

## Tech stack

- Next.js 15 (App Router) + React 19 + TypeScript 5 + Tailwind CSS
- Supabase (`@supabase/supabase-js ^2.45.0`) — Postgres + Auth, with a clean
  fallback to **in-memory seeded demo data** when env vars are unset
- Google Gemini (`@google/genai`) — document extraction (Phase 2)
- Recharts (`^2.13.0`), `qrcode.react` (`^4.1.0`), `lucide-react` (`^0.450.0`)
- Telegram Bot API — document ingestion via `/api/telegram/webhook` (Phase 4)

## Setup

```bash
npm install
cp .env.example .env.local   # then fill in values
npm run dev                  # http://localhost:3000
```

**No Supabase?** Leave the `NEXT_PUBLIC_SUPABASE_*` values blank — the app runs
instantly on the seeded demo patient **"Rajan, 58"** (Type 2 Diabetes +
Hypertension, 5 records).

**Database:** run `supabase/schema.sql`, then the numbered migrations in
`supabase/migrations/` (`002_phase5_users_and_b2.sql`,
`003_phase6_manual_meds.sql`, `004_phase7_share_links.sql`,
`005_phase7_telegram_sessions.sql`), in the Supabase SQL editor.

## Scripts

| Command | What it does |
| ------- | ------------ |
| `npm run dev` | Start dev server |
| `npm run build` | Production build |
| `npm run typecheck` | `tsc --noEmit` typecheck |
| `npm run start` | Serve the production build |

## Environment variables

| Variable | Used by | Notes |
| -------- | ------- | ----- |
| `NEXT_PUBLIC_SUPABASE_URL` | data layer | Blank → seeded demo data |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | data layer | Blank → seeded demo data |
| `GEMINI_API_KEY` | `/api/extract` (Phase 2) | Gemini API key |
| `TELEGRAM_BOT_TOKEN` | `/api/telegram/webhook` (Phase 4) | Telegram bot token |
| `SESSION_SECRET` | auth (Phase 5) | Long random string to sign session cookies |
| `B2_ENDPOINT` / `B2_REGION` | B2 storage (Phase 5) | Backblaze B2 S3 endpoint + region |
| `B2_KEY_ID` / `B2_APPLICATION_KEY` | B2 storage (Phase 5) | Backblaze B2 application key credentials |
| `B2_BUCKET_NAME` | B2 storage (Phase 5) | Private bucket name |

## Project structure

```
app/
  page.tsx                      # dashboard (client)
  login/page.tsx                # sign-in page (Phase 5)
  register/page.tsx             # registration page (Phase 5)
  share/[id]/page.tsx           # read-only doctor summary (no login)
  api/extract/route.ts          # Gemini extraction (Phase 2)
  api/telegram/webhook/route.ts # Telegram bot ingestion (Phase 4)
  api/auth/*/route.ts           # register / login / logout / me (Phase 5)
  api/documents/[id]/file       # B2 upload + presigned URL (Phase 5)
components/
  medi-log-app.tsx              # dashboard orchestrator
  review-form.tsx               # split-screen editable review
  timeline.tsx                  # filter tabs + search
  record-modal.tsx              # record detail modal
  lab-trend-chart.tsx           # Recharts lab trends
  share-modal.tsx               # QR share modal
lib/
  types.ts / seed.ts / data.ts  # types, demo data, data layer
  extract.ts                    # shared Gemini extraction helper
  telegram.ts                   # Telegram Bot API helpers
  image.ts                      # client-side image compression
  auth.ts                       # password hashing + signed session cookies
  users.ts                      # app_users persistence
  b2.ts                         # Backblaze B2 storage helpers
supabase/
  schema.sql                    # tables + seed
  migrations/002_phase5_users_and_b2.sql
  migrations/003_phase6_manual_meds.sql
  migrations/004_phase7_share_links.sql
  migrations/005_phase7_telegram_sessions.sql
.env.example
```

## Phases

1. ~~Phase 1 — Skeleton, env, schema, seeded data~~ ✅
2. ~~Phase 2 — Direct Gemini extraction~~ ✅
3. ~~Phase 3 — Main UI, split review screen, timeline~~ ✅
4. ~~Phase 4 — Lab trend chart, doctor-share QR, Telegram bot~~ ✅
5. **Phase 5 — Multi-user auth, family profiles & B2 storage** *(current)*
6. ~~Phase 6 — verification / review workflow~~ ✅
7. **Phase 7 — password-protected Telegram bot & expiring QR share links** *(current)*

## Auth & B2 (Phase 5)

- Run the migration `supabase/migrations/002_phase5_users_and_b2.sql` in the
  Supabase SQL editor (adds `app_users`, new columns on `documents`/
  `medications`, and `share_links`).
- Auth endpoints: `POST /api/auth/register`, `POST /api/auth/login`,
  `POST /api/auth/logout`, `GET /api/auth/me`. Passwords are scrypt-hashed with
  a per-user salt; sessions use a signed `HttpOnly` cookie (`medilog_session`).
- Install the new deps: `npm install` (pulls `@aws-sdk/client-s3` and
  `@aws-sdk/s3-request-presigner`).
- Set `SESSION_SECRET` (any long random string) and the `B2_*` variables in
  `.env.local` to enable signed, private document storage.

## Telegram bot setup

1. Create a bot with [@BotFather](https://t.me/BotFather) → `/newbot` → copy the token.
2. Add it to `.env.local`:
   ```
   TELEGRAM_BOT_TOKEN=123456:ABC-...
   ```
3. Expose your dev server publicly (Telegram requires a public HTTPS URL):
   ```bash
   ngrok http 3000                 # or:
   cloudflared tunnel --url http://localhost:3000
   ```
   In production, use your deployed URL (e.g. `https://medilog.vercel.app`).
4. Register the webhook (replace `TOKEN` and `DOMAIN`):
   ```bash
   curl "https://api.telegram.org/bot<TOKEN>/setWebhook?url=https://<DOMAIN>/api/telegram/webhook"
   ```
5. Verify it's set:
   ```bash
   curl "https://api.telegram.org/bot<TOKEN>/getWebhookInfo"
   ```
6. Message the bot: send `/start`, `/help`, then a photo of a prescription or
   lab report. The photo is downloaded, extracted with Gemini, saved, and the
   bot replies with a formatted summary.

A plain `GET /api/telegram/webhook` returns `{ ok: true, configured: ... }`
for a quick health check.

## Test `/api/extract` (curl)

```bash
# multipart form-data (recommended)
curl -X POST http://localhost:3000/api/extract \
  -F "file=@/path/to/prescription.jpg"

# JSON base64
data=$(base64 < /path/to/prescription.jpg)
curl -X POST http://localhost:3000/api/extract \
  -H "Content-Type: application/json" \
  -d "{\"imageBase64\":\"$data\",\"mimeType\":\"image/jpeg\"}"
```

## Notes

- Extraction models: primary `gemini-3.8-flash`, fallback
  `gemini-3.5-flash-lite`. Edit the constants in `lib/extract.ts` if your API
  key needs different model IDs. Both `/api/extract` and the Telegram bot use
  this shared helper.
- `@google/genai` is pinned to `^3.9.0` (installs 3.x). It uses the current
  `ai.interactions.create(...)` API.
# medilog-2.0
