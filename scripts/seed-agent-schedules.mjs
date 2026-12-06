/**
 * Idempotent demo schedule loader: Dec 2026 WORK/RDO/HOLIDAY rows for all agents,
 * plus a second OU "after" batch for schedule-change before/after demos.
 */
import "dotenv/config";
import { randomUUID } from "node:crypto";
import { fromZonedTime } from "date-fns-tz";
import pg from "pg";

const TIME_ZONE = "Asia/Manila";
const DATES = Array.from({ length: 30 }, (_, i) => `2026-12-${String(i + 1).padStart(2, "0")}`);
const HOLIDAYS = new Set(["2026-12-08", "2026-12-25", "2026-12-30"]);
const BUCKET_TIMES = {
  OPENER: ["06:00", "15:00"],
  MID: ["10:00", "19:00"],
  CLOSER: ["14:00", "23:00"],
};

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const client = await pool.connect();

function dateValue(dateKey) {
  const [y, m, d] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function isRdo(dateKey, teamIndex) {
  const weekday = dateValue(dateKey).getUTCDay();
  return weekday === (6 + teamIndex) % 7 || weekday === teamIndex % 7;
}

function shiftInstants(dateKey, bucket) {
  const [start, end] = BUCKET_TIMES[bucket];
  return {
    shiftStart: fromZonedTime(`${dateKey}T${start}:00`, TIME_ZONE),
    shiftEnd: fromZonedTime(`${dateKey}T${end}:00`, TIME_ZONE),
  };
}

function bucketForAgent(employeeId) {
  const n = Number(String(employeeId).replace(/\D/g, "")) || 1;
  return ["OPENER", "MID", "CLOSER"][(n - 1) % 3];
}

try {
  await client.query("BEGIN");

  const site = (await client.query(`SELECT id FROM sites ORDER BY created_at LIMIT 1`)).rows[0];
  if (!site) throw new Error("No site found. Run full db:seed first.");

  const teams = (
    await client.query(
      `SELECT t.id, t.lob_id, t.code,
              ROW_NUMBER() OVER (ORDER BY t.code) - 1 AS team_index
       FROM teams t
       WHERE t.site_id = $1
       ORDER BY t.code`,
      [site.id],
    )
  ).rows;

  const teamById = new Map(teams.map((t) => [t.id, t]));
  const agents = (
    await client.query(
      `SELECT id, employee_id, team_id, lob_id, site_id
       FROM users
       WHERE role = 'AGENT' AND deleted_at IS NULL AND status = 'ACTIVE' AND site_id = $1
       ORDER BY employee_id`,
      [site.id],
    )
  ).rows;
  if (!agents.length) throw new Error("No agents found.");

  const scheduler = (
    await client.query(
      `SELECT id FROM users WHERE role = 'SCHEDULER' AND deleted_at IS NULL AND site_id = $1 LIMIT 1`,
      [site.id],
    )
  ).rows[0];
  if (!scheduler) throw new Error("No scheduler found.");

  // Clear only live assignments for Dec 2026 so we can re-demo safely.
  await client.query(
    `DELETE FROM swap_assignment_holds h
     USING shift_swap_requests s
     WHERE h.swap_id = s.id AND s.site_id = $1`,
    [site.id],
  );
  await client.query(`DELETE FROM shift_swap_requests WHERE site_id = $1`, [site.id]);
  await client.query(
    `DELETE FROM shift_assignment_revisions r
     USING shift_assignments a
     WHERE r.assignment_id = a.id
       AND a.site_id = $1
       AND a.date >= DATE '2026-12-01'
       AND a.date <= DATE '2026-12-30'`,
    [site.id],
  );
  await client.query(
    `DELETE FROM shift_assignments
     WHERE site_id = $1 AND date >= DATE '2026-12-01' AND date <= DATE '2026-12-30'`,
    [site.id],
  );

  const batchId = randomUUID();
  await client.query(
    `INSERT INTO upload_batches
      (id, kind, status, site_id, file_name, uploaded_by_id, row_count, committed_at, created_at, updated_at)
     VALUES ($1, 'SCHEDULE', 'COMMITTED', $2, 'demo-agent-schedules.csv', $3, $4, NOW(), NOW(), NOW())`,
    [batchId, site.id, scheduler.id, agents.length * DATES.length],
  );

  const shiftRows = [];
  for (const agent of agents) {
    const team = teamById.get(agent.team_id);
    const teamIndex = team ? Number(team.team_index) : 0;
    const bucket = bucketForAgent(agent.employee_id);
    for (const dateKey of DATES) {
      const holiday = HOLIDAYS.has(dateKey);
      const rdo = isRdo(dateKey, teamIndex);
      const working = !holiday && !rdo;
      const times = working ? shiftInstants(dateKey, bucket) : { shiftStart: null, shiftEnd: null };
      shiftRows.push({
        id: randomUUID(),
        userId: agent.id,
        siteId: agent.site_id,
        lobId: agent.lob_id,
        teamId: agent.team_id,
        date: dateKey,
        shiftStart: times.shiftStart,
        shiftEnd: times.shiftEnd,
        shiftType: holiday ? "HOLIDAY" : rdo ? "RDO" : "WORK",
        bucket: working ? bucket : "NONE",
      });
    }
  }

  const chunk = 200;
  for (let i = 0; i < shiftRows.length; i += chunk) {
    const part = shiftRows.slice(i, i + chunk);
    const values = [];
    const params = [];
    let p = 1;
    for (const row of part) {
      values.push(
        `($${p++}, $${p++}, $${p++}, $${p++}, $${p++}, $${p++}::date, $${p++}, $${p++}, $${p++}::shift_type, $${p++}::shift_bucket, 'UPLOAD'::shift_source, $${p++}, NOW(), NOW())`,
      );
      params.push(
        row.id,
        row.userId,
        row.siteId,
        row.lobId,
        row.teamId,
        row.date,
        row.shiftStart,
        row.shiftEnd,
        row.shiftType,
        row.bucket,
        batchId,
      );
    }
    await client.query(
      `INSERT INTO shift_assignments
        (id, user_id, site_id, lob_id, team_id, date, shift_start, shift_end, shift_type, bucket, source, upload_batch_id, created_at, updated_at)
       VALUES ${values.join(",")}`,
      params,
    );
  }

  // Ensure baseline OU exists (seed may already have it); add a second "after" batch for demos.
  const lobs = (await client.query(`SELECT id FROM lobs WHERE site_id = $1`, [site.id])).rows;
  const afterBatchId = randomUUID();
  await client.query(
    `INSERT INTO upload_batches
      (id, kind, status, site_id, file_name, uploaded_by_id, row_count, committed_at, created_at, updated_at)
     VALUES ($1, 'OVER_UNDER', 'COMMITTED', $2, 'demo-ou-after-schedule-change.csv', $3, $4, NOW(), NOW(), NOW())`,
    [afterBatchId, site.id, scheduler.id, lobs.length * DATES.length * 48],
  );

  const ouRows = [];
  for (const lob of lobs) {
    for (const dateKey of DATES) {
      for (let minute = 0; minute < 1440; minute += 30) {
        const bump = dateKey === "2026-12-15" && minute >= 600 && minute < 720 ? 2 : 0;
        const variance = (minute % 180 === 0 ? 1 : 0) + bump;
        const derived = minute < 480 ? "OPENER" : minute < 900 ? "MID" : "CLOSER";
        ouRows.push({
          id: randomUUID(),
          batchId: afterBatchId,
          siteId: site.id,
          lobId: lob.id,
          date: dateKey,
          intervalStartMinute: minute,
          intervalEndMinute: minute + 30,
          required: 8,
          scheduled: 8 + variance,
          variance,
          derivedBucket: derived,
        });
      }
    }
  }

  for (let i = 0; i < ouRows.length; i += chunk) {
    const part = ouRows.slice(i, i + chunk);
    const values = [];
    const params = [];
    let p = 1;
    for (const row of part) {
      values.push(
        `($${p++}, $${p++}, $${p++}, $${p++}, $${p++}::date, $${p++}, $${p++}, $${p++}, $${p++}, $${p++}, $${p++}::shift_bucket, NOW())`,
      );
      params.push(
        row.id,
        row.batchId,
        row.siteId,
        row.lobId,
        row.date,
        row.intervalStartMinute,
        row.intervalEndMinute,
        row.required,
        row.scheduled,
        row.variance,
        row.derivedBucket,
      );
    }
    await client.query(
      `INSERT INTO over_under_entries
        (id, batch_id, site_id, lob_id, date, interval_start_minute, interval_end_minute, required, scheduled, variance, derived_bucket, created_at)
       VALUES ${values.join(",")}`,
      params,
    );
  }

  // Sample in-app notifications for first three agents + leads.
  const notifUsers = (
    await client.query(
      `SELECT id FROM users
       WHERE site_id = $1 AND deleted_at IS NULL
         AND (work_email IN ('a001@wfm.local','a002@wfm.local','lead.care@wfm.local','scheduler.care@wfm.local'))`,
      [site.id],
    )
  ).rows;
  for (const user of notifUsers) {
    const id = randomUUID();
    await client.query(
      `INSERT INTO notifications
        (id, user_id, channel, template, payload, status, idempotency_key, sent_at, created_at, updated_at)
       VALUES ($1, $2, 'IN_APP', 'demo.welcome', $3::jsonb, 'SENT', $4, NOW(), NOW(), NOW())
       ON CONFLICT (idempotency_key) DO NOTHING`,
      [
        id,
        user.id,
        JSON.stringify({
          subject: "Welcome to WFM Commons",
          body: "Schedules are loaded for December 2026. You can request VL, shift swaps, and schedule changes from the workspace.",
        }),
        `demo-welcome-${user.id}`,
      ],
    );
  }

  await client.query("COMMIT");
  console.log(
    JSON.stringify(
      {
        ok: true,
        agents: agents.length,
        shifts: shiftRows.length,
        ouAfterRows: ouRows.length,
        scheduleBatchId: batchId,
        ouAfterBatchId: afterBatchId,
      },
      null,
      2,
    ),
  );
} catch (error) {
  await client.query("ROLLBACK");
  console.error(error);
  process.exitCode = 1;
} finally {
  client.release();
  await pool.end();
}
