# ReStocka

**Sell it before it spoils. Stock smarter next week.**

ReStocka is waste-prevention software for food sellers, with a surplus marketplace built in. This repo is the hackathon build of PRD v2.0.

## Run it

```bash
npm install
npm run dev        # http://localhost:3000
```

Optional: copy `.env.example` to `.env.local` and set `ANTHROPIC_API_KEY`. The WhatsApp listing parser and photo freshness grader then use Claude. Without a key they fall back to offline rules, so the demo still works with no network access.

## Accounts and roles

Everyone signs in with a **phone number and a 6-digit code** (PRD §7: phone-verified accounts). Each role gets its own screens and its own insights:

| Role | Signs up with | Home | Insights |
|---|---|---|---|
| Seller | business name, type, area | `/sell` Today | `/insights`: own business only |
| Buyer | name, area | `/market` Deals | `/impact`: kg rescued, ₦ saved, CO₂e, order history |
| Farm / compost | farm name, type, area, what they take | `/farm` Offers | `/impact`: kg received, ₦ saved vs buying feed |
| ReStocka team (admin) | not public | `/insights` | pilot-wide, any seller |

- **Browsing deals is public;** reserving needs a buyer account.
- **Security is enforced on the server** (`src/app/api/action/route.ts`, `src/lib/auth.ts`): every action checks the signed-in user. Sellers can only touch their own batches, buyers and farms only their own orders. IDs sent by the browser are never trusted for ownership. Sessions use an `HttpOnly` cookie, and only a hash of the token is stored. Codes are single-use, expire after 10 minutes, allow 5 attempts, and can be resent after 30 seconds.
- **Demo mode** (on in development; in production only with `RESTOCKA_DEMO=1`): no SMS is sent, so the code is shown on screen. 11 seeded demo accounts log in with one tap from the Log in page or the homepage cards. The demo controls (clock, reset) also appear only in demo mode. Reset keeps accounts people created.
- **Before the pilot:** connect an SMS or WhatsApp provider in `deliverCode()` (`src/lib/auth.ts`), set `RESTOCKA_AUTH_SECRET`, turn demo mode off, and move users and sessions to Supabase Auth.

## Data and hosting

- **Database: Supabase Postgres.** With `DATABASE_URL` or `POSTGRES_URL` set, all data (accounts, sessions, sellers, listings, orders, the event ledger) is stored in the tables from `supabase/migrations/0001_restocka.sql`. Without one, the app runs in memory, which is fine for local development.
- **How it stays correct on many servers** (`src/lib/persist.ts`): each request checks a version number, reloads if another server changed something, runs the logic, and saves only the rows that changed. Writes hold a Postgres advisory lock inside a transaction. Tested with two servers and 20 simultaneous reservations on a 4-item batch: exactly 4 succeed.
- **Row-level security is on with no policies,** so Supabase's public API keys can't read or change these tables. Only the app's server, using the database connection string, can.
- **Hosting: Vercel** at **https://userestocka.vercel.app** (project `restocka`), functions in London (`lhr1`, set in `vercel.json`) to sit next to the database.

### Deploy

1. Vercel dashboard → project **restocka** → **Storage** → **Create Database** → **Supabase**. Pick the **London (eu-west-2)** region and connect it to the project. This adds `POSTGRES_URL` and the related variables.
2. Locally: `vercel env pull .env.local`, then `npm run db:migrate` (creates the tables).
3. `vercel deploy --prod`. On first request the app seeds the demo data into the empty database.

Environment variables: `POSTGRES_URL` (from Supabase), `RESTOCKA_DEMO=1` (demo mode on the live link), `RESTOCKA_AUTH_SECRET` (random; already set), and optionally `ANTHROPIC_API_KEY`.

## What's in the demo

| Page | Persona | PRD features |
|---|---|---|
| `/sell` | Mama Bisi (trader), Tunde (bakery) | WhatsApp listing bot (FR-401), Quick list + photo grading (FR-101a), smart markdown (FR-102a), safety rules (§7), pickup-code verification with partial pickup (FR-206), spoilage logging (FR-106), forecast insight banner |
| `/market` | Aisha (student buyer) | List and map views, distance sort and filters (FR-201a), pay-to-reserve with a 15-minute hold (FR-203a, simulated), pickup codes shown only to the buyer, impact counter |
| `/farm` | Emeka (pig farm), poultry, BSF compost | Tier-2 standing orders (FR-202a), auto-offer at the cutoff, hard block on meat for pig farms (African swine fever), weekly kg caps |
| `/insights` | Tunde, Ngozi | KPIs with formula and data window (FR-301a), 7-day surplus forecast with backtest MAPE (FR-305), day-of-week insight with ₦ saving, kg diverted by outcome, ESG CSV export |

**Navigation:** Sell · Buy · Farms · Insights. On phones these sit in a bottom tab bar.

**Demo button (top right):** move the clock forward 1h / 3h to run the scheduled jobs (release unpaid holds, drop prices, Tier-2 cutoff, expire batches), reset the demo data, and watch the live activity feed. It is kept out of the product screens on purpose.

## The 3-minute demo script

1. **Sell:** log in as Mama Bisi (Log in → demo accounts), tap the sample "20 crate tomato, soft small, must go before 6" and press **List am**.
2. **Sell → Quick list:** tap "sample: soft" to grade a tomato photo. Watch the price drop.
3. **Buy** (second window or phone): reserve, pay, get the code. Back on **Sell**, the buyer appears under "Buyers coming to collect"; enter the code to confirm.
4. **Farms:** open Demo and move the clock 1h twice. Unsold bread and tomatoes are offered to Emeka; sardine rolls are blocked for the pig farm and go to compost.
5. **Insights:** "Make 8% less bread on Mondays, save ≈ ₦143,540/month", plus kg diverted and ₦ recovered.

## Architecture

- **Next.js 16 (App Router) + Tailwind 4 + Recharts**, one codebase for web and API.
- **Data:** `src/lib/store.ts` is an in-memory store shaped like the Supabase v2 schema in `supabase/schema.sql` (event ledger, computed status, payments, standing orders, RLS, pg_cron jobs). Swap it for Supabase calls for the pilot. Clients poll every 1.5 s; use Supabase Realtime in production.
- **Every KPI comes from the `batch_events` ledger** (`src/lib/analytics.ts`).
- **Forecast:** same-weekday mean over 6 weeks × a clipped recent-trend ratio, backtested over 21 days. Accuracy on seeded data is illustrative.
- **AI:** `src/lib/ai.ts` calls `claude-opus-5-5` with structured outputs (zod) at low effort, with server-side refusal fallback enabled. Offline fallbacks live in `src/lib/parse-heuristic.ts`.

## Honest limits of this build

- Payments are simulated. No gateway is called; wire Paystack or Flutterwave test mode before the pilot.
- Sign-in uses ReStocka's own phone-code system, with users and sessions stored in Supabase. Supabase Auth's phone login needs an SMS provider (e.g. Twilio); switch to it once one is connected.
- No SMS is sent yet; in demo mode the sign-in code is shown on screen.
- Pickup codes are stored in plain text in the demo store. The SQL schema stores a hash.
- CO₂e factors in `src/lib/catalog.ts` are placeholders. Replace them with a cited source before publishing impact numbers.
- Seed data is synthetic. Replace prices and volumes with your field-interview numbers.
