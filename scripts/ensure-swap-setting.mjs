import "dotenv/config";
import pg from "pg";

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();

const site = await client.query("select id, code from sites limit 1");
if (!site.rows[0]) throw new Error("No site found");

await client.query(
  `insert into system_settings (id, site_id, key, value, updated_at)
   values (gen_random_uuid()::text, $1, 'swapTeamScope', to_jsonb($2::text), now())
   on conflict (site_id, key) do update set value = excluded.value, updated_at = now()`,
  [site.rows[0].id, "CROSS_TEAM"],
);

console.log("swapTeamScope ready for", site.rows[0].code);
await client.end();
