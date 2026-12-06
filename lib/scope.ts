import { prisma } from "@/lib/db/prisma";
import {
  isUnrestrictedAdmin,
  scopeAllows,
  type AccessTarget,
  type Role,
  type ScopeGrant,
} from "@/lib/auth/permissions";
import { loadScopeGrants } from "@/lib/auth/guard";

export async function grantsFor(userId: string, role: Role): Promise<{
  grants: ScopeGrant[];
  unrestricted: boolean;
}> {
  const grants = await loadScopeGrants(userId);
  return { grants, unrestricted: isUnrestrictedAdmin(role, grants) };
}

export function assertScope(
  grants: ScopeGrant[],
  unrestricted: boolean,
  target: AccessTarget,
): boolean {
  return scopeAllows(grants, target, unrestricted);
}

export async function listAccessibleLobs(userId: string, role: Role, siteId: string) {
  const { grants, unrestricted } = await grantsFor(userId, role);
  const lobs = await prisma.lob.findMany({
    where: { siteId, deletedAt: null },
    orderBy: { code: "asc" },
    select: { id: true, code: true, name: true, siteId: true },
  });
  if (unrestricted || role === "ADMIN") {
    if (grants.length === 0) return lobs;
  }
  return lobs.filter((lob) => assertScope(grants, unrestricted, { siteId, lobId: lob.id }));
}

export async function listAccessibleTeams(userId: string, role: Role, siteId: string, lobId?: string) {
  const { grants, unrestricted } = await grantsFor(userId, role);
  const teams = await prisma.team.findMany({
    where: {
      siteId,
      deletedAt: null,
      ...(lobId ? { lobId } : {}),
    },
    orderBy: { code: "asc" },
    select: { id: true, code: true, name: true, siteId: true, lobId: true },
  });
  return teams.filter((team) =>
    assertScope(grants, unrestricted, { siteId: team.siteId, lobId: team.lobId, teamId: team.id }),
  );
}
