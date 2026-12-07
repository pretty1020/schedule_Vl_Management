import "dotenv/config";
import { readFileSync } from "node:fs";

const env = Object.fromEntries(
  readFileSync(new URL("../.env", import.meta.url), "utf8")
    .split(/\r?\n/)
    .filter((line) => line && !line.startsWith("#") && line.includes("="))
    .map((line) => {
      const i = line.indexOf("=");
      return [line.slice(0, i), line.slice(i + 1).replace(/^"|"$/g, "")];
    }),
);

const base = "http://localhost:3000";
const password = env.SEED_USER_PASSWORD;
const adminPassword = env.ADMIN_PASSWORD || password;
const adminEmail = env.ADMIN_EMAIL || "support@wfmcommons.com";

async function login(email, loginPassword = password) {
  const jar = new Map();
  const store = (res) => {
    const raw = typeof res.headers.getSetCookie === "function" ? res.headers.getSetCookie() : [];
    for (const c of raw) {
      const [pair] = c.split(";");
      const eq = pair.indexOf("=");
      jar.set(pair.slice(0, eq), pair.slice(eq + 1));
    }
  };
  const cookie = () => [...jar.entries()].map(([k, v]) => `${k}=${v}`).join("; ");
  const csrfRes = await fetch(`${base}/api/auth/csrf`, { headers: { cookie: cookie() } });
  store(csrfRes);
  const { csrfToken } = await csrfRes.json();
  const loginRes = await fetch(`${base}/api/auth/callback/credentials`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", cookie: cookie() },
    body: new URLSearchParams({
      csrfToken,
      email,
      password: loginPassword,
      callbackUrl: "/",
      json: "true",
    }),
    redirect: "manual",
  });
  store(loginRes);
  return cookie();
}

async function check(cookie, path, markers) {
  const res = await fetch(`${base}${path}`, { headers: { cookie }, redirect: "manual" });
  const text = res.status === 200 ? await res.text() : "";
  const missing = markers.filter((m) => !text.includes(m));
  return { path, status: res.status, ok: res.status === 200 && missing.length === 0, missing };
}

const agent = await login("a001@wfm.local");
const lead = await login("lead.care@wfm.local");
const scheduler = await login("scheduler.care@wfm.local");
const director = await login("director@wfm.local");
const admin = await login(adminEmail, adminPassword);

const publicHome = await fetch(`${base}/`, { redirect: "manual" });
const publicHtml = publicHome.status === 200 ? await publicHome.text() : "";
const results = [
  {
    path: "/",
    status: publicHome.status,
    ok:
      publicHome.status === 200 &&
      publicHtml.toLowerCase().includes("interactive product tour") &&
      !publicHtml.includes("Neon-ready"),
    missing:
      publicHome.status === 200
        ? [
            ...(!publicHtml.toLowerCase().includes("interactive product tour")
              ? ["interactive product tour"]
              : []),
            ...(publicHtml.includes("Neon-ready") ? ["remove Neon-ready"] : []),
          ]
        : ["expected 200"],
  },
  await check(agent, "/profile", ["My profile", "Supervisor", "Care Lead"]),
  await check(agent, "/schedule", ["My schedule", "WORK", "Supervisor"]),
  await check(lead, "/profile", ["My profile", "Director+", "Manila Director+"]),
  await check(agent, "/swaps", ["Request swap"]),
  await check(agent, "/schedule-changes", ["Change my shift"]),
  await check(agent, "/notifications", ["Notifications"]),
  await check(agent, "/guide", ["How it works"]),
  await check(lead, "/console/team-schedules", ["Team schedules"]),
  await check(lead, "/console/staffing", ["Weekly staffing"]),
  await check(lead, "/console/queue", ["Leave queue", "View only"]),
  await check(scheduler, "/console/dashboard", [
    "Operations dashboard",
    "Production headcount",
    "Leave by day",
    "Approved leave source",
    "Schedule change requests",
  ]),
  await check(scheduler, "/console/staffing", ["Weekly staffing"]),
  await check(scheduler, "/console/edit-schedule", ["Edit schedule", "Save"]),
  await check(scheduler, "/console/uploads", ["Replace existing schedules"]),
  await check(scheduler, "/console/schedule-changes", ["Schedule changes"]),
  await check(director, "/console/dashboard", ["Operations dashboard", "Production headcount"]),
  await check(director, "/console/approval-flow", ["Approval hierarchy"]),
  await check(admin, "/admin/approval-flow", ["Approval hierarchy"]),
];

{
  // Agents cannot open the analytics dashboard (Managers/OPS_LEADER can).
  const denied = await fetch(`${base}/console/dashboard`, {
    headers: { cookie: agent },
    redirect: "manual",
  });
  results.push({
    path: "/console/dashboard (agent denied)",
    status: denied.status,
    ok: denied.status >= 300 && denied.status < 400,
    missing: denied.status >= 300 && denied.status < 400 ? [] : ["expected redirect"],
  });
}

{
  // Managers (OPS_LEADER) may view dashboard.
  results.push(await check(lead, "/console/dashboard", ["Operations dashboard", "Production headcount"]));
}

const loginPage = await fetch(`${base}/login`);
const loginHtml = await loginPage.text();
results.push({
  path: "/login",
  status: loginPage.status,
  ok:
    loginPage.status === 200 &&
    loginHtml.includes("schedule changes") &&
    loginHtml.includes("Automated notifications"),
  missing: [],
});

console.log(JSON.stringify(results, null, 2));
console.log("FAIL", results.filter((r) => !r.ok).length);
