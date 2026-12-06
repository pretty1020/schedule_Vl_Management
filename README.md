# WFM Commons

Schedules and vacation leave for a call-center workforce management team. Agents see their shifts and the VL slots in their own bucket. Schedulers upload staffing and set the daily cap. The allocation engine splits that cap across Opener, Mid, and Closer.

Phases 1–8 are implemented: admin config, CSV uploads, allocation persistence, agent portal, scheduler/ops console, Resend/Inngest notifications, swaps, and reports.

## Stack

- Next.js 16 App Router, TypeScript, Tailwind
- Lakebase Postgres on Neon, Prisma ORM 7
- Auth.js v5 credentials with a 12-hour JWT. Role and status are re-read from the database on each request. Optional Google and Microsoft sign-in when those environment variables are set.
- Vitest for the allocation engine and permission checks

## Setup

1. Install dependencies: `npm install`
2. Copy `.env.example` to `.env` and fill in the Neon URLs, `AUTH_SECRET`, and `SEED_USER_PASSWORD` (12+ characters).
3. Apply the schema: `npm run db:migrate`
4. Load the demo site: `npm run db:seed`
5. Start the app: `npm run dev`

The database is the Neon project **WFM Schedules Leave** in the **WFM Commons** org, region Singapore (`aws-ap-southeast-1`), database `wfm`. Use the direct (non-pooler) URL as `DATABASE_URL_UNPOOLED` for migrations and seed. Use the pooled URL as `DATABASE_URL` for the running app.

`npm test` runs the unit tests. `GET /api/health` checks the database.

## Demo sign-in

See [DEMO_CREDENTIALS.md](./DEMO_CREDENTIALS.md). Every seeded user shares `SEED_USER_PASSWORD` from `.env`. With `EMAIL_DEV_MODE=true`, the login page lists clickable sample accounts.

| Work email | Role | Lands on |
| --- | --- | --- |
| `support@wfmcommons.com` | Admin | `/admin/users` |
| `scheduler.care@wfm.local` | Scheduler, Care | `/console/dashboard` |
| `scheduler.sales@wfm.local` | Scheduler, Sales | `/console/dashboard` |
| `lead.care@wfm.local` | Ops leader, Care | `/console/dashboard` |
| `lead.sales@wfm.local` | Ops leader, Sales | `/console/dashboard` |
| `director@wfm.local` | Director+ | `/console/dashboard` |
| `a001@wfm.local` | Agent, Care Alpha opener | `/schedule` |

Agents `a001` through `a060` are split across Care Alpha, Care Beta, Sales Alpha, and Sales Beta, with 20 in each shift bucket. Schedules and over/under cover 1–30 December 2026. Manila holidays are 8, 25, and 30 December. 24 December is a site-wide VL blackout.

## Architecture

```mermaid
flowchart LR
  Agent[Agent portal] --> Actions[Server actions]
  Console[Scheduler and ops] --> Actions
  Admin[Admin] --> Actions
  Actions --> Auth[Auth and RBAC]
  Actions --> Engine[Allocation engine]
  Actions --> Db[(Neon Postgres)]
  Engine --> Db
  Jobs[Inngest jobs] --> Mail[Resend]
  Db --> Jobs
```

Calendar dates are PostgreSQL `DATE` values. Shift start and end are UTC instants. The site timezone, `Asia/Manila` for the seed site, decides which calendar day a shift belongs to and how buckets are classified.

`proxy.ts` only redirects. Layouts and `requirePermission()` read the user from the database before showing a page or changing data.

## Allocation

Strategy `LARGEST_REMAINDER_V1` lives in `lib/allocation` and does not touch the database.

1. Spare for a bucket is the sum of positive over/under variances in that bucket's coverage window. A negative interval adds nothing.
2. The cap is the number of agents scheduled `WORK` or `LEAVE` in that bucket. The floor is leave already approved.
3. Approved leave is assigned first. If those floors already exceed `totalSlots`, the floors stay and the day is flagged.
4. If every bucket has zero spare, new slots stay at the floor and the day is marked "Understaffed, VL not recommended."
5. Otherwise the remaining seats are split by spare, using the largest-remainder method. A bucket that would exceed its cap is fixed at the cap and the leftover seats are split again. Seats that still cannot be placed become `shortfall`.
6. A bucket with zero spare does not receive spill from a capped bucket.
7. Ties go Opener, then Mid, then Closer.

Worked examples:

- `totalSlots = 10`, spare `6 / 2 / 2` → `6 / 2 / 2`.
- `totalSlots = 5`, spare `1 / 1 / 1` → `2 / 2 / 1`.
- The same spare with every cap at 1 → `1 / 1 / 1`, shortfall `2`.
- Floors `{Opener: 3, Mid: 0, Closer: 0}` and `totalSlots = 5` → `4 / 1 / 0`.

An overridden or locked day keeps its numbers when a later over/under file arrives. Reset to Auto is the only way back.

## Environment

See `.env.example`. Secrets stay in `.env`.

`AUTH_GOOGLE_ID` / `AUTH_GOOGLE_SECRET` and `AUTH_MICROSOFT_ID` / `AUTH_MICROSOFT_SECRET` / `AUTH_MICROSOFT_TENANT_ID` turn on SSO when they are set. Credentials work without them.

## Docker

`Dockerfile` builds a standalone Next.js image. It expects the Neon URLs at runtime. Generate the Prisma client during the image build with any syntactically valid `DATABASE_URL_UNPOOLED`; the build does not connect.

```bash
docker build -t wfm-commons .
docker run --env-file .env -p 3000:3000 wfm-commons
```
