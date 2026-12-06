# Demo credentials

Shared password for every seeded user comes from `SEED_USER_PASSWORD` in your local `.env` (never commit that file). Re-seed with `npm run db:seed` if accounts are missing.

| Work email | Role | Home |
| --- | --- | --- |
| `support@wfmcommons.com` | Admin (`ADMIN_PASSWORD`) | `/admin/users` |
| `scheduler.care@wfm.local` | Scheduler (Care) | `/console/dashboard` |
| `scheduler.sales@wfm.local` | Scheduler (Sales) | `/console/dashboard` |
| `lead.care@wfm.local` | Ops leader (Care) | `/console/dashboard` |
| `lead.sales@wfm.local` | Ops leader (Sales) | `/console/dashboard` |
| `director@wfm.local` | Director+ (site) | `/console/dashboard` |
| `a001@wfm.local` … `a060@wfm.local` | Agent | `/schedule` |

Useful agent samples:

- `a001@wfm.local` — Care, opener, pending VL on 2026-12-10
- `a002@wfm.local` — Care, mid, approved VL on 2026-12-10
- `a031@wfm.local` — Sales, opener, approved VL on 2026-12-11

The login page also shows these accounts when `EMAIL_DEV_MODE=true`.
