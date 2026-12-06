import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { prisma } from "@/lib/db/prisma";
import {
  hasPermission,
  homePath,
  isUnrestrictedAdmin,
  scopeAllows,
  type AccessTarget,
  type Permission,
  type Role,
  type ScopeGrant,
} from "@/lib/auth/permissions";

export type SessionUser = {
  id: string;
  name: string;
  email: string;
  role: Role;
  siteId: string;
  status: "ACTIVE" | "INACTIVE" | "SUSPENDED";
  employeeId: string;
};

export async function getSessionUser(): Promise<SessionUser | null> {
  const session = await auth();
  const user = session?.user;
  if (!user?.id || !user.role || !user.siteId || !user.employeeId || !user.email) return null;
  if (user.status !== "ACTIVE") return null;
  return {
    id: user.id,
    name: user.name ?? user.email,
    email: user.email,
    role: user.role,
    siteId: user.siteId,
    status: user.status,
    employeeId: user.employeeId,
  };
}

export async function requireUser(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  return user;
}

export async function requireRole(roles: readonly Role[]): Promise<SessionUser> {
  const user = await requireUser();
  if (!roles.includes(user.role)) redirect(homePath(user.role));
  return user;
}

export async function loadScopeGrants(userId: string): Promise<ScopeGrant[]> {
  const rows = await prisma.userScope.findMany({
    where: { userId },
    select: { siteId: true, lobId: true, teamId: true },
  });
  return rows.map((row) => ({
    siteId: row.siteId,
    lobId: row.lobId,
    teamId: row.teamId,
  }));
}

export async function requirePermission(
  permission: Permission,
  target?: AccessTarget,
): Promise<SessionUser> {
  const user = await requireUser();
  if (!hasPermission(user.role, permission)) redirect(homePath(user.role));
  if (target) {
    const grants = await loadScopeGrants(user.id);
    const allowed = scopeAllows(grants, target, isUnrestrictedAdmin(user.role, grants));
    if (!allowed) redirect(homePath(user.role));
  }
  return user;
}
