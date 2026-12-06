# Smoke checklist

1. Sign in as `a001@wfm.local` → `/schedule`, open availability and apply a future VL date with spare.
2. Sign in as `scheduler.care@wfm.local` → queue approve/reject, planner override with reason, uploads template download.
3. Sign in as `support@wfmcommons.com` → users/org/blackouts/holidays/audit/templates.
4. `GET /api/health` returns `{ status: "ok", db: "up" }`.
5. Wrong password shows generic error.
