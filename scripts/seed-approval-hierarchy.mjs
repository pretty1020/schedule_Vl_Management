import "dotenv/config";
import { randomUUID } from "node:crypto";
import pg from "pg";

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const site = (await pool.query("SELECT id FROM sites LIMIT 1")).rows[0];
const admin = (await pool.query("SELECT id FROM users WHERE role = 'ADMIN' LIMIT 1")).rows[0];
const value = {
  swap: { requireOps: true, finalApprover: "SCHEDULER" },
  leave: { requireOps: true, finalApprover: "SCHEDULER" },
  scheduleChange: { requireOps: false, finalApprover: "SCHEDULER" },
};
await pool.query(
  `INSERT INTO system_settings (id, site_id, key, value, updated_by_id, updated_at)
   VALUES ($1, $2, 'approvalHierarchy', $3::jsonb, $4, NOW())
   ON CONFLICT (site_id, key)
   DO UPDATE SET value = EXCLUDED.value, updated_by_id = EXCLUDED.updated_by_id, updated_at = NOW()`,
  [randomUUID(), site.id, JSON.stringify(value), admin.id],
);
const a001 = (
  await pool.query(
    `SELECT COUNT(*)::int AS n
     FROM shift_assignments s
     JOIN users u ON u.id = s.user_id
     WHERE u.work_email = 'a001@wfm.local' AND s.voided_at IS NULL`,
  )
).rows[0];
console.log(JSON.stringify({ ok: true, a001Shifts: a001.n, hierarchy: value }, null, 2));
await pool.end();
