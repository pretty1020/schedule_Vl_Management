import "dotenv/config";
import pg from "pg";

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const client = await pool.connect();
try {
  const cols = await client.query(
    `SELECT column_name FROM information_schema.columns WHERE table_name = 'users' ORDER BY ordinal_position`,
  );
  const shifts = await client.query(
    `SELECT COUNT(*)::int AS n, MIN(date)::text AS min_d, MAX(date)::text AS max_d FROM shift_assignments WHERE voided_at IS NULL`,
  );
  const ou = await client.query(`SELECT COUNT(*)::int AS n FROM over_under_entries`);
  const users = await client.query(`SELECT COUNT(*)::int AS n FROM users`);
  console.log(
    JSON.stringify(
      {
        userColumns: cols.rows.map((r) => r.column_name),
        users: users.rows[0].n,
        shifts: shifts.rows[0],
        overUnder: ou.rows[0].n,
      },
      null,
      2,
    ),
  );
} finally {
  client.release();
  await pool.end();
}
