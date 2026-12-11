# Finasset Goal Planner

A goal-based planning tool for **NLF Adhira Asset Services LLP (Finasset)**, AMFI-registered Mutual Fund Distributor, ARN-195172.

- **Public planner (`/`)**: clients go through four short chapters (goal, situation, feelings, plan), get an investor type, a model category mix, a goal projection, and can send the plan to Finasset with consent.
- **Advisor dashboard (`/advisor`)**: every lead and meeting profile, status and owner, notes, WhatsApp summary, downloadable PDF risk-profile report, meeting planner, engine settings with version history, and team accounts.

Clients only ever see **categories**. Scheme names stay inside the advisor dashboard and PDF reports.

## How it is built

| Part | Where |
|---|---|
| Planner engine (scoring, models, projections) | `src/lib/engine/` (pure TypeScript, unit-tested) |
| Questions, presets, default settings | `src/lib/engine/config.ts` |
| Public planner UI | `src/components/planner/` |
| Advisor pages and server actions | `src/app/advisor/` |
| Lead API (public form) | `src/app/api/leads/route.ts` |
| PDF report | `src/app/api/advisor/leads/[id]/pdf/route.tsx` |
| Database tables | `src/db/schema.ts`, migrations in `drizzle/` |
| Consent, disclaimer wording | `src/lib/consent.ts` |

Stack: Next.js 15, React 19, PostgreSQL with Drizzle ORM, `jose` sessions, `@react-pdf/renderer`.

## Run it on your computer

Needs Node.js 20+ and a PostgreSQL database (local, or a free cloud one such as Neon).

```bash
npm install
cp .env.example .env        # then fill in DATABASE_URL, SESSION_SECRET, ADMIN_EMAIL, ADMIN_PASSWORD
npm run db:migrate          # creates the tables
npm run db:seed             # creates the first admin and engine settings v1
npm run dev                 # http://localhost:3000 and http://localhost:3000/advisor
```

## Put it online (recommended: Vercel + Neon)

1. Create a free Postgres database at neon.tech, region **Singapore** or **Mumbai** if offered. Copy its connection string (it ends with `?sslmode=require`).
2. At vercel.com, import the `Finasset2021/finasset-goal-planner` GitHub repo.
3. In the Vercel project, add the environment variables from `.env.example` (`DATABASE_URL`, `SESSION_SECRET`, `CRON_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME`).
4. Deploy. The `vercel-build` script applies database migrations and creates the admin account (only if it doesn't exist yet) before every build.
5. To use `plan.finasset.in`: in Vercel, Settings → Domains → add it; then ask whoever manages finasset.in DNS to add the CNAME record Vercel shows.

Any other Node host (Railway, Render, a VPS) works the same way: set the environment variables, run `npm run db:migrate`, `npm run build`, `npm start`.

## Everyday tasks

- **Change schemes, return assumptions, model portfolios or the market ticker**: Advisor dashboard → Engine settings. Each save is a new version; old client profiles keep the version they were made with.
- **Add a team member**: Advisor dashboard → Team (admins only).
- **Client asks to delete their data**: open the client, tick the confirmation and press Delete permanently (admins only).
- **Change a question or the scoring**: edit `src/lib/engine/config.ts` or `engine.ts`, then run `npm test`. Update the tests if a number is meant to change.

## Checks

```bash
npm test         # engine unit tests (matches the approved prototype's numbers)
npm run lint
npm run build
```

## Notes

- The market ticker updates itself, on any Vercel plan. During market hours (9:15 am to 3:30 pm IST, weekdays) a page visit triggers a background refresh at most every 15 minutes. `vercel.json` also schedules `/api/cron/market` once a day at 4:10 pm IST for the closing levels (Vercel's free plan allows only daily schedules). It tries NSE first, then Yahoo Finance, and labels the strip with the source and time. Data older than four days is never shown as current; the manual levels in Engine settings are the fallback. On other hosts, call the route on a schedule with header `Authorization: Bearer <CRON_SECRET>`.
- Lead submissions are limited to 5 valid submissions per IP every 10 minutes, with a hidden honeypot field for bots.
- PDF font: Noto Sans (SIL Open Font License), in `public/fonts/`, includes the ₹ sign. The PDF route loads the font and logo over HTTP from the site itself.
- Compliance: the planner shows illustrative model allocations, not investment advice. Have the consent text, disclaimer and investor-type wording reviewed before launch.
Deployed by Finasset.
PDF fix.
PDF fixed.
PDF fix 2.
Fini robot added.
New goals added.
