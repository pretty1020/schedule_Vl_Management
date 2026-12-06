import type { Prisma, PrismaClient, Role } from "@/generated/prisma/client";

type AuditClient = PrismaClient | Prisma.TransactionClient;

export async function writeAudit(
  db: AuditClient,
  input: {
    actorId?: string | null;
    actorRole?: Role | null;
    action: string;
    entityType: string;
    entityId: string;
    siteId?: string | null;
    lobId?: string | null;
    reason?: string | null;
    before?: Prisma.InputJsonValue;
    after?: Prisma.InputJsonValue;
  },
) {
  return db.auditLog.create({
    data: {
      actorId: input.actorId ?? null,
      actorRole: input.actorRole ?? null,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId,
      siteId: input.siteId ?? null,
      lobId: input.lobId ?? null,
      reason: input.reason ?? null,
      before: input.before,
      after: input.after,
    },
  });
}
