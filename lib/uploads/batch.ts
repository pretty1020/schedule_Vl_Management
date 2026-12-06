import type { Prisma, PrismaClient, Role, UploadBatch, UploadKind } from "@/generated/prisma/client";
import { writeAudit } from "@/lib/audit";
import { chunk, type UploadDb } from "@/lib/uploads/shared";

export type UploadActor = { id: string; role: Role; siteId: string };

export type UploadFileMeta = {
  fileName: string;
  contentType?: string | null;
  byteSize: number;
  checksumSha256: string;
};

/** Minimal row shape shared by every validator. */
export type ReportableRow = {
  rowNumber: number;
  raw: Record<string, string>;
  errors: string[];
};

export type BatchErrorReport = {
  headerErrors: string[];
  rows: Array<{ rowNumber: number; messages: string[] }>;
  truncated: boolean;
};

const MAX_REPORTED_ROWS = 200;

export function buildErrorReport(headerErrors: readonly string[], rows: readonly ReportableRow[]): BatchErrorReport {
  const failing = rows.filter((row) => row.errors.length > 0);
  return {
    headerErrors: [...headerErrors],
    rows: failing.slice(0, MAX_REPORTED_ROWS).map((row) => ({ rowNumber: row.rowNumber, messages: row.errors })),
    truncated: failing.length > MAX_REPORTED_ROWS,
  };
}

export function readErrorReport(value: unknown): BatchErrorReport | null {
  if (!value || typeof value !== "object") return null;
  const report = value as Partial<BatchErrorReport>;
  if (!Array.isArray(report.headerErrors) || !Array.isArray(report.rows)) return null;
  return {
    headerErrors: report.headerErrors.filter((entry): entry is string => typeof entry === "string"),
    rows: report.rows.filter(
      (entry): entry is { rowNumber: number; messages: string[] } =>
        !!entry && typeof entry.rowNumber === "number" && Array.isArray(entry.messages),
    ),
    truncated: report.truncated === true,
  };
}

/** Stores every parsed row (VALID or ERROR) against the batch. */
export async function persistBatchRows(
  db: UploadDb,
  batchId: string,
  rows: readonly ReportableRow[],
): Promise<void> {
  for (const part of chunk(rows, 1000)) {
    await db.uploadBatchRow.createMany({
      data: part.map((row) => ({
        batchId,
        rowNumber: row.rowNumber,
        raw: row.raw,
        status: row.errors.length > 0 ? ("ERROR" as const) : ("VALID" as const),
        messages: row.errors.length > 0 ? row.errors : undefined,
      })),
    });
  }
}

type FailedBatchInput = {
  kind: UploadKind;
  status: "REJECTED" | "FAILED";
  actor: UploadActor;
  lobId?: string | null;
  file: UploadFileMeta;
  headerErrors?: readonly string[];
  rows?: readonly ReportableRow[];
  /** Free-form failure message for FAILED batches. */
  failureMessage?: string;
};

/**
 * Persists a batch that never reached COMMITTED so it still shows up in history.
 * Always runs in its own transaction, so call it outside the failed commit transaction.
 */
export async function recordFailedBatch(prisma: PrismaClient, input: FailedBatchInput): Promise<UploadBatch> {
  const rows = input.rows ?? [];
  const headerErrors = [...(input.headerErrors ?? [])];
  if (input.failureMessage) headerErrors.push(input.failureMessage);
  const errorCount = rows.filter((row) => row.errors.length > 0).length + headerErrors.length;
  const now = new Date();

  return prisma.$transaction(
    async (tx) => {
      const batch = await tx.uploadBatch.create({
        data: {
          kind: input.kind,
          status: input.status,
          siteId: input.actor.siteId,
          lobId: input.lobId ?? null,
          fileName: input.file.fileName,
          contentType: input.file.contentType ?? null,
          byteSize: input.file.byteSize,
          checksumSha256: input.file.checksumSha256,
          uploadedById: input.actor.id,
          rowCount: rows.length,
          errorCount,
          errorReport: buildErrorReport(headerErrors, rows) as unknown as Prisma.InputJsonValue,
          rejectedAt: input.status === "REJECTED" ? now : null,
        },
      });
      await persistBatchRows(tx, batch.id, rows);
      await writeAudit(tx, {
        actorId: input.actor.id,
        actorRole: input.actor.role,
        action: input.status === "REJECTED" ? "UPLOAD_REJECTED" : "UPLOAD_FAILED",
        entityType: "UploadBatch",
        entityId: batch.id,
        siteId: input.actor.siteId,
        lobId: input.lobId ?? null,
        after: { kind: input.kind, fileName: input.file.fileName, rowCount: rows.length, errorCount },
      });
      return batch;
    },
    { timeout: 60_000, maxWait: 10_000 },
  );
}

/** Returns the LOB id shared by every id in the list, or null when mixed or empty. */
export function commonLobId(lobIds: readonly string[]): string | null {
  const first = lobIds[0];
  if (!first) return null;
  return lobIds.every((id) => id === first) ? first : null;
}
