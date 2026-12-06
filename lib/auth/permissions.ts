export const ROLES = [
  "AGENT",
  "OPS_TEAM_LEAD",
  "OPS_MANAGER",
  "OPS_LEADER",
  "DIRECTOR",
  "SCHEDULER",
  "WFM_LEADER",
  "ADMIN",
] as const;

export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  AGENT: "Agent",
  OPS_TEAM_LEAD: "Ops Team Lead",
  OPS_MANAGER: "Ops Manager",
  OPS_LEADER: "Ops Leader",
  DIRECTOR: "Director+",
  SCHEDULER: "Scheduler",
  WFM_LEADER: "WFM Leader",
  ADMIN: "Admin",
};

export const PERMISSIONS = [
  "schedule:read:own",
  "schedule:read:team",
  "schedule:upload",
  "staffing:upload",
  "allocation:plan",
  "allocation:override",
  "allocation:lock",
  "leave:apply",
  "leave:cancel:own",
  "leave:decide",
  "leave:escalate",
  "leave:director",
  "bucket-rule:manage",
  "blackout:manage",
  "holiday:manage",
  "report:read",
  "dashboard:read",
  "user:manage",
  "org:manage",
  "policy:manage",
  "audit:read",
  "audit:read:site",
  "template:manage",
  "settings:manage",
  "hierarchy:manage",
  "swap:request",
  "swap:decide",
] as const;

export type Permission = (typeof PERMISSIONS)[number];

const AGENT_PERMISSIONS = [
  "schedule:read:own",
  "leave:apply",
  "leave:cancel:own",
  "swap:request",
] as const satisfies readonly Permission[];

/** Floor ops — team coverage and leave/swap decisions. */
const OPS_TEAM_LEAD_PERMISSIONS = [
  ...AGENT_PERMISSIONS,
  "schedule:read:team",
  "leave:decide",
  "report:read",
  "swap:decide",
] as const satisfies readonly Permission[];

/** Ops managers / legacy OPS_LEADER — override + settings + analytics dashboard. */
const OPS_MANAGER_PERMISSIONS = [
  ...OPS_TEAM_LEAD_PERMISSIONS,
  "allocation:override",
  "settings:manage",
  "dashboard:read",
] as const satisfies readonly Permission[];

/** Director+ — escalate target; can update approval hierarchy with Admin. */
const DIRECTOR_PERMISSIONS = [
  ...OPS_MANAGER_PERMISSIONS,
  "leave:director",
  "audit:read:site",
  "hierarchy:manage",
] as const satisfies readonly Permission[];

const SCHEDULER_PERMISSIONS = [
  ...OPS_MANAGER_PERMISSIONS,
  "schedule:upload",
  "staffing:upload",
  "allocation:plan",
  "allocation:lock",
  "bucket-rule:manage",
  "blackout:manage",
  "holiday:manage",
  "audit:read:site",
  "leave:escalate",
] as const satisfies readonly Permission[];

/** WFM Leader — assigned by Admin; full scheduling without hierarchy admin. */
const WFM_LEADER_PERMISSIONS = [
  ...SCHEDULER_PERMISSIONS,
  "leave:director",
  "policy:manage",
  "template:manage",
] as const satisfies readonly Permission[];

const MATRIX: Record<Role, readonly Permission[]> = {
  AGENT: AGENT_PERMISSIONS,
  OPS_TEAM_LEAD: OPS_TEAM_LEAD_PERMISSIONS,
  OPS_MANAGER: OPS_MANAGER_PERMISSIONS,
  OPS_LEADER: OPS_MANAGER_PERMISSIONS,
  DIRECTOR: DIRECTOR_PERMISSIONS,
  SCHEDULER: SCHEDULER_PERMISSIONS,
  WFM_LEADER: WFM_LEADER_PERMISSIONS,
  ADMIN: PERMISSIONS,
};

export type AccessTarget = {
  siteId: string;
  lobId?: string | null;
  teamId?: string | null;
};

export type ScopeGrant = {
  siteId: string;
  lobId: string | null;
  teamId: string | null;
};

export function permissionsFor(role: Role): readonly Permission[] {
  return MATRIX[role];
}

export function hasPermission(role: Role, permission: Permission): boolean {
  return MATRIX[role].includes(permission);
}

export function isOpsRole(role: Role | string): boolean {
  return (
    role === "OPS_TEAM_LEAD" ||
    role === "OPS_MANAGER" ||
    role === "OPS_LEADER" ||
    role === "DIRECTOR"
  );
}

export function isDirectorPlus(role: Role | string): boolean {
  return role === "DIRECTOR" || role === "WFM_LEADER" || role === "ADMIN";
}

/** Scheduler, WFM, Manager, Director+ — analytics dashboard (view only). */
export function canAccessDashboard(role: Role | string): boolean {
  return (
    role === "SCHEDULER" ||
    role === "WFM_LEADER" ||
    role === "OPS_MANAGER" ||
    role === "OPS_LEADER" ||
    role === "DIRECTOR" ||
    role === "ADMIN"
  );
}

export function isConsoleRole(role: Role | string): boolean {
  return role !== "AGENT";
}

export function homePath(role: Role): string {
  switch (role) {
    case "ADMIN":
      return "/admin/users";
    case "SCHEDULER":
    case "WFM_LEADER":
      return "/console/dashboard";
    case "OPS_MANAGER":
    case "OPS_LEADER":
    case "DIRECTOR":
      return "/console/dashboard";
    case "OPS_TEAM_LEAD":
      return "/console/queue";
    default:
      return "/schedule";
  }
}

/**
 * A blank lob or team on a grant covers everything under that site or LOB.
 * Admin accounts with zero grants are unrestricted. Any other role with zero grants has no elevated scope.
 */
export function scopeAllows(
  grants: readonly ScopeGrant[],
  target: AccessTarget,
  unrestricted: boolean,
): boolean {
  if (unrestricted) return true;
  return grants.some((grant) => {
    if (grant.siteId !== target.siteId) return false;
    if (!grant.lobId) return true;
    if (grant.lobId !== (target.lobId ?? null)) return false;
    if (!grant.teamId) return true;
    return grant.teamId === (target.teamId ?? null);
  });
}

export function isUnrestrictedAdmin(role: Role, grants: readonly ScopeGrant[]): boolean {
  return role === "ADMIN" && grants.length === 0;
}

const PROTECTED_PREFIXES = [
  "/profile",
  "/schedule",
  "/availability",
  "/requests",
  "/swaps",
  "/schedule-changes",
  "/notifications",
  "/guide",
  "/console",
  "/admin",
];

// /console/dashboard is covered by /console prefix.

export function isProtectedPath(pathname: string): boolean {
  return pathname === "/" || PROTECTED_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

/** Returns a redirect path, or null when the request may continue. */
export function proxyRedirect(input: {
  pathname: string;
  loggedIn: boolean;
  role?: Role | null;
}): string | null {
  const { pathname, loggedIn, role } = input;
  if (
    pathname.startsWith("/api/auth") ||
    pathname.startsWith("/api/health") ||
    pathname.startsWith("/api/inngest") ||
    pathname.startsWith("/api/webhooks") ||
    pathname.startsWith("/api/templates") ||
    pathname.startsWith("/_next")
  ) {
    return null;
  }

  if (pathname === "/login") {
    return loggedIn && role ? homePath(role) : null;
  }

  if (isProtectedPath(pathname) && !loggedIn) {
    const callback = pathname === "/" ? "" : `?callbackUrl=${encodeURIComponent(pathname)}`;
    return `/login${callback}`;
  }

  if (!loggedIn || !role) return null;

  if (pathname.startsWith("/admin") && role !== "ADMIN") return homePath(role);
  if (pathname.startsWith("/console") && role === "AGENT") return homePath(role);
  return null;
}

export function safeCallbackPath(value: string | null | undefined): string | null {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.includes("\\")) {
    return null;
  }
  return value;
}
