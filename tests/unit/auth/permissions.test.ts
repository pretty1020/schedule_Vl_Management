import { describe, expect, it } from "vitest";
import {
  canAccessDashboard,
  hasPermission,
  homePath,
  isDirectorPlus,
  isUnrestrictedAdmin,
  proxyRedirect,
  scopeAllows,
} from "@/lib/auth/permissions";

describe("permissions", () => {
  it("lets an agent apply and keeps allocation changes with scheduler and ops", () => {
    expect(hasPermission("AGENT", "leave:apply")).toBe(true);
    expect(hasPermission("AGENT", "allocation:override")).toBe(false);
    expect(hasPermission("AGENT", "schedule:upload")).toBe(false);
    expect(hasPermission("OPS_LEADER", "allocation:override")).toBe(true);
    expect(hasPermission("OPS_TEAM_LEAD", "leave:decide")).toBe(true);
    expect(hasPermission("OPS_MANAGER", "settings:manage")).toBe(true);
    expect(hasPermission("OPS_LEADER", "schedule:upload")).toBe(false);
    expect(hasPermission("SCHEDULER", "schedule:upload")).toBe(true);
    expect(hasPermission("SCHEDULER", "leave:escalate")).toBe(true);
    expect(hasPermission("DIRECTOR", "leave:director")).toBe(true);
    expect(hasPermission("DIRECTOR", "hierarchy:manage")).toBe(true);
    expect(hasPermission("OPS_LEADER", "hierarchy:manage")).toBe(false);
    expect(hasPermission("SCHEDULER", "hierarchy:manage")).toBe(false);
    expect(hasPermission("WFM_LEADER", "schedule:upload")).toBe(true);
    expect(hasPermission("WFM_LEADER", "leave:director")).toBe(true);
    expect(hasPermission("WFM_LEADER", "hierarchy:manage")).toBe(false);
    expect(hasPermission("ADMIN", "user:manage")).toBe(true);
    expect(hasPermission("ADMIN", "hierarchy:manage")).toBe(true);
  });

  it("sends each role to their home", () => {
    expect(homePath("AGENT")).toBe("/schedule");
    expect(homePath("SCHEDULER")).toBe("/console/dashboard");
    expect(homePath("WFM_LEADER")).toBe("/console/dashboard");
    expect(homePath("OPS_MANAGER")).toBe("/console/dashboard");
    expect(homePath("OPS_LEADER")).toBe("/console/dashboard");
    expect(homePath("DIRECTOR")).toBe("/console/dashboard");
    expect(homePath("OPS_TEAM_LEAD")).toBe("/console/queue");
    expect(homePath("ADMIN")).toBe("/admin/users");
  });

  it("matches site, LOB, and team grants", () => {
    const grants = [
      { siteId: "manila", lobId: "care", teamId: null },
      { siteId: "manila", lobId: "sales", teamId: "alpha" },
    ];
    expect(scopeAllows(grants, { siteId: "manila", lobId: "care", teamId: "beta" }, false)).toBe(true);
    expect(scopeAllows(grants, { siteId: "manila", lobId: "sales", teamId: "alpha" }, false)).toBe(true);
    expect(scopeAllows(grants, { siteId: "manila", lobId: "sales", teamId: "beta" }, false)).toBe(false);
    expect(scopeAllows([], { siteId: "cebu", lobId: "care" }, true)).toBe(true);
    expect(isUnrestrictedAdmin("ADMIN", [])).toBe(true);
    expect(isUnrestrictedAdmin("ADMIN", grants)).toBe(false);
    expect(isUnrestrictedAdmin("SCHEDULER", [])).toBe(false);
    expect(isDirectorPlus("DIRECTOR")).toBe(true);
    expect(isDirectorPlus("WFM_LEADER")).toBe(true);
  });
});

describe("proxyRedirect", () => {
  it("sends anonymous visitors to login and signed-in visitors home", () => {
    expect(proxyRedirect({ pathname: "/schedule", loggedIn: false })).toBe(
      "/login?callbackUrl=%2Fschedule",
    );
    expect(proxyRedirect({ pathname: "/", loggedIn: false })).toBeNull();
    expect(proxyRedirect({ pathname: "/login", loggedIn: true, role: "AGENT" })).toBe("/schedule");
    expect(proxyRedirect({ pathname: "/api/health", loggedIn: false })).toBeNull();
  });

  it("keeps agents out of the console and non-admins out of admin", () => {
    expect(proxyRedirect({ pathname: "/admin/users", loggedIn: true, role: "AGENT" })).toBe("/schedule");
    expect(proxyRedirect({ pathname: "/console/queue", loggedIn: true, role: "AGENT" })).toBe("/schedule");
    expect(proxyRedirect({ pathname: "/admin/users", loggedIn: true, role: "SCHEDULER" })).toBe(
      "/console/dashboard",
    );
    expect(proxyRedirect({ pathname: "/console/queue", loggedIn: true, role: "SCHEDULER" })).toBeNull();
    expect(proxyRedirect({ pathname: "/console/bucket-rules", loggedIn: true, role: "SCHEDULER" })).toBeNull();
    expect(proxyRedirect({ pathname: "/console/bucket-rules", loggedIn: true, role: "AGENT" })).toBe(
      "/schedule",
    );
    expect(proxyRedirect({ pathname: "/admin/users", loggedIn: true, role: "ADMIN" })).toBeNull();
  });

  it("gives schedulers config permissions without full admin", () => {
    expect(hasPermission("SCHEDULER", "bucket-rule:manage")).toBe(true);
    expect(hasPermission("SCHEDULER", "blackout:manage")).toBe(true);
    expect(hasPermission("SCHEDULER", "holiday:manage")).toBe(true);
    expect(hasPermission("SCHEDULER", "user:manage")).toBe(false);
    expect(hasPermission("OPS_LEADER", "leave:decide")).toBe(true);
    expect(hasPermission("OPS_LEADER", "schedule:upload")).toBe(false);
    expect(hasPermission("OPS_LEADER", "settings:manage")).toBe(true);
    expect(hasPermission("SCHEDULER", "settings:manage")).toBe(true);
  });

  it("limits the analytics dashboard to scheduler, WFM, manager, and director+", () => {
    expect(canAccessDashboard("SCHEDULER")).toBe(true);
    expect(canAccessDashboard("WFM_LEADER")).toBe(true);
    expect(canAccessDashboard("OPS_MANAGER")).toBe(true);
    expect(canAccessDashboard("OPS_LEADER")).toBe(true);
    expect(canAccessDashboard("DIRECTOR")).toBe(true);
    expect(canAccessDashboard("ADMIN")).toBe(true);
    expect(canAccessDashboard("OPS_TEAM_LEAD")).toBe(false);
    expect(canAccessDashboard("AGENT")).toBe(false);
    expect(hasPermission("SCHEDULER", "dashboard:read")).toBe(true);
    expect(hasPermission("OPS_TEAM_LEAD", "dashboard:read")).toBe(false);
    expect(hasPermission("AGENT", "dashboard:read")).toBe(false);
  });
});
