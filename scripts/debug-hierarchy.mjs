import "dotenv/config";
import pg from "pg";

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const settings = await pool.query(
  `SELECT s.id, s.site_id, s.key, s.value::text, s.updated_at, u.work_email
   FROM system_settings s
   LEFT JOIN users u ON u.id = s.updated_by_id
   WHERE s.key = 'approvalHierarchy'`,
);
const admins = await pool.query(
  `SELECT id, work_email, site_id, role FROM users WHERE role = 'ADMIN' AND deleted_at IS NULL`,
);
console.log(JSON.stringify({ settings: settings.rows, admins: admins.rows }, null, 2));
await pool.end();
