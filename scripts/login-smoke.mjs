/**
 * Smoke-test credentials login + role home redirect for Agent A001.
 * Uses Auth.js CSRF + credentials callback (same path as a successful browser form POST).
 */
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
const email = "a001@wfm.local";
const password = env.SEED_USER_PASSWORD;
if (!password) throw new Error("SEED_USER_PASSWORD missing");

const jar = new Map();

function storeCookies(res) {
  const raw = typeof res.headers.getSetCookie === "function" ? res.headers.getSetCookie() : [];
  for (const c of raw) {
    const [pair] = c.split(";");
    const eq = pair.indexOf("=");
    jar.set(pair.slice(0, eq), pair.slice(eq + 1));
  }
}

function cookieHeader() {
  return [...jar.entries()].map(([k, v]) => `${k}=${v}`).join("; ");
}

const csrfRes = await fetch(`${base}/api/auth/csrf`, { headers: { cookie: cookieHeader() } });
storeCookies(csrfRes);
const { csrfToken } = await csrfRes.json();

const body = new URLSearchParams({
  csrfToken,
  email,
  password,
  callbackUrl: "/schedule",
  json: "true",
});

const loginRes = await fetch(`${base}/api/auth/callback/credentials`, {
  method: "POST",
  headers: {
    "content-type": "application/x-www-form-urlencoded",
    cookie: cookieHeader(),
  },
  body,
  redirect: "manual",
});
storeCookies(loginRes);

const sessionRes = await fetch(`${base}/api/auth/session`, {
  headers: { cookie: cookieHeader() },
});
const session = await sessionRes.json();

const scheduleRes = await fetch(`${base}/schedule`, {
  headers: { cookie: cookieHeader() },
  redirect: "manual",
});

console.log(
  JSON.stringify(
    {
      loginStatus: loginRes.status,
      role: session?.user?.role ?? null,
      email: session?.user?.email ?? null,
      scheduleStatus: scheduleRes.status,
      scheduleLocation: scheduleRes.headers.get("location"),
      ok: session?.user?.role === "AGENT" && session?.user?.email === email && scheduleRes.status === 200,
    },
    null,
    2,
  ),
);
