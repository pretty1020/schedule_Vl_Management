import type { PrismaClient, ShiftBucket, UploadBatch } from "@/generated/prisma/client";
import { recomputeDailyAllocation } from "@/lib/allocation/persist";
import { writeAudit } from "@/lib/audit";
import type { AccessTarget } from "@/lib/auth/permissions";
import { csvToRecords } from "@/lib/uploads/csv";
import {
  commonLobId,
  persistBatchRows,
  type UploadActor,
  type UploadFileMeta,
} from "@/lib/uploads/batch";
import {
  MAX_UPLOAD_ROWS,
  chunk,
  deriveIntervalBucket,
  loadBucketRules,
  parseDateKey,
  round2,
  rulesForLob,
  type BucketRuleInput,
  type UploadDb,
} from "@/lib/uploads/shared";

export const OVER_UNDER_HEADERS = [
  "lob_code",
  "date",
  "interval_start_minute",
  "interval_end_minute",
  "required",
  "scheduled",
] as const;

const MAX_DECIMAL = 999_999.99;

export type OverUnderContext = {
  siteId: string;
  /** Keyed by upper-cased LOB code. */
  lobsByCode: ReadonlyMap<string, { id: string }>;
  bucketRules: readonly BucketRuleInput[];
  /** Scope check for the uploading actor. Omit to allow every LOB in the site. */
  canUpload?: (target: AccessTarget) => boolean;
};

export type ParsedOverUnderRow = {
  lobId: string;
  lobCode: string;
  date: Date;
  dateKey: string;
  intervalStartMinute: number;
  intervalEndMinute: number;
  required: number;
  scheduled: number;
  variance: number;
  derivedBucket: ShiftBucket;
};

export type ValidatedOverUnderRow = {
  rowNumber: number;
  raw: Record<string, string>;
  errors: string[];
  parsed: ParsedOverUnderRow | null;
};

export type OverUnderValidation = {
  headerErrors: string[];
  rows: ValidatedOverUnderRow[];
  rowCount: number;
  errorCount: number;
  ok: boolean;
};

export async function loadOverUnderContext(
  db: UploadDb,
  input: { siteId: string; canUpload?: (target: AccessTarget) => boolean },
): Promise<OverUnderContext> {
  const [lobs, bucketRules] = await Promise.all([
    db.lob.findMany({
      where: { siteId: input.siteId, deletedAt: null },
      select: { id: true, code: true },
    }),
    loadBucketRules(db, input.siteId),
  ]);
  return {
    siteId: input.siteId,
    lobsByCode: new Map(lobs.map((lob) => [lob.code.toUpperCase(), { id: lob.id }])),
    bucketRules,
    canUpload: input.canUpload,
  };
}

function parseMinute(value: string): number | null {
  if (!/^\d{1,4}$/.test(value)) return null;
  const minute = Number(value);
  return minute >= 0 && minute <= 1440 ? minute : null;
}

function parseQuantity(value: string): number | null {
  if (!/^\d+(?:\.\d+)?$/.test(value)) return null;
  const amount = round2(Number(value));
  return Number.isFinite(amount) && amount <= MAX_DECIMAL ? amount : null;
}

export function validateOverUnderRows(
  rows: readonly string[][],
  context: OverUnderContext,
): OverUnderValidation {
  const { headerErrors, records } = csvToRecords(rows, OVER_UNDER_HEADERS);
  if (headerErrors.length === 0 && records.length === 0) headerErrors.push("The file has no data rows.");
  if (records.length > MAX_UPLOAD_ROWS) {
    headerErrors.push(`The file has ${records.length} rows; the limit is ${MAX_UPLOAD_ROWS}.`);
  }
  if (headerErrors.length > 0) {
    return { headerErrors, rows: [], rowCount: 0, errorCount: 0, ok: false };
  }

  const seen = new Set<string>();
  const validated: ValidatedOverUnderRow[] = records.map(({ rowNumber, values }) => {
    const errors: string[] = [];

    const lobCode = values.lob_code.toUpperCase();
    const lob = lobCode ? context.lobsByCode.get(lobCode) : undefined;
    if (!lobCode) errors.push("lob_code is required.");
    else if (!lob) errors.push(`Unknown lob_code "${values.lob_code}" for this site.`);
    else if (context.canUpload && !context.canUpload({ siteId: context.siteId, lobId: lob.id })) {
      errors.push(`You are not permitted to upload staffing for LOB "${lobCode}".`);
    }

    const date = parseDateKey(values.date);
    if (!date) errors.push(`date "${values.date}" must be a valid YYYY-MM-DD date.`);

    const start = parseMinute(values.interval_start_minute);
    const end = parseMinute(values.interval_end_minute);
    if (start === null) errors.push("interval_start_minute must be an integer from 0 to 1440.");
    if (end === null) errors.push("interval_end_minute must be an integer from 0 to 1440.");
    if (start !== null && end !== null && end <= start) {
      errors.push("interval_end_minute must be greater than interval_start_minute.");
    }

    const required = parseQuantity(values.required);
    const scheduled = parseQuantity(values.scheduled);
    if (required === null) errors.push("required must be a non-negative number (max 2 decimals).");
    if (scheduled === null) errors.push("scheduled must be a non-negative number (max 2 decimals).");

    if (lob && date && start !== null) {
      const key = `${lobCode}|${values.date}|${start}`;
      if (seen.has(key)) {
        errors.push(`Duplicate interval for ${lobCode} on ${values.date} starting at minute ${start}.`);
      }
      seen.add(key);
    }

    let parsed: ParsedOverUnderRow | null = null;
    if (
      errors.length === 0 &&
      lob &&
      date &&
      start !== null &&
      end !== null &&
      required !== null &&
      scheduled !== null
    ) {
      parsed = {
        lobId: lob.id,
        lobCode,
        date,
        dateKey: values.date,
        intervalStartMinute: start,
        intervalEndMinute: end,
        required,
        scheduled,
        variance: round2(scheduled - required),
        derivedBucket: deriveIntervalBucket(start, end, rulesForLob(context.bucketRules, lob.id)),
      };
    }
    return { rowNumber, raw: values, errors, parsed };
  });

  const errorCount = validated.filter((row) => row.errors.length > 0).length;
  return { headerErrors: [], rows: validated, rowCount: validated.length, errorCount, ok: errorCount === 0 };
}

/**
 * Recomputes every existing daily allocation (all leave types) for one lob+date.
 * Allocations that do not exist yet are not created because totalSlots is unknown here.
 */
async function recomputeLobDate(
  db: UploadDb,
  input: { actor: UploadActor; siteId: string; lobId: string; date: Date; reason: string },
): Promise<number> {
  const allocations = await db.dailyVLAllocation.findMany({
    where: { lobId: input.lobId, date: input.date },
    select: { leaveTypeId: true },
    orderBy: { leaveTypeId: "asc" },
  });
  for (const { leaveTypeId } of allocations) {
    await recomputeDailyAllocation({
      prisma: db,
      siteId: input.siteId,
      lobId: input.lobId,
      leaveTypeId,
      date: input.date,
      actorId: input.actor.id,
      actorRole: input.actor.role,
      reason: input.reason,
    });
  }
  return allocations.length;
}

export type CommitOverUnderResult = { batch: UploadBatch; entries: number; activations: number };

/**
 * Commits a fully valid over/under file: PENDING -> VALIDATED -> COMMITTED.
 * Creates OverUnderEntry rows, makes this batch the active StaffingActivation for each
 * lob+date it covers (deactivating the previous one), then recomputes existing allocations.
 */
export async function commitOverUnderBatch(
  prisma: PrismaClient,
  input: { actor: UploadActor; file: UploadFileMeta; validation: OverUnderValidation },
): Promise<CommitOverUnderResult> {
  const { actor, file, validation } = input;
  if (!validation.ok || validation.rowCount === 0) {
    throw new Error("Cannot commit an over/under batch that failed validation.");
  }
  const parsedRows = validation.rows.flatMap((row) => (row.parsed ? [row.parsed] : []));

  return prisma.$transaction(
    async (tx) => {
      const batch = await tx.uploadBatch.create({
        data: {
          kind: "OVER_UNDER",
          status: "PENDING",
          siteId: actor.siteId,
          lobId: commonLobId(parsedRows.map((row) => row.lobId)),
          fileName: file.fileName,
          contentType: file.contentType ?? null,
          byteSize: file.byteSize,
          checksumSha256: file.checksumSha256,
          uploadedById: actor.id,
          rowCount: validation.rowCount,
          errorCount: 0,
        },
      });
      await persistBatchRows(tx, batch.id, validation.rows);
      await tx.uploadBatch.update({ where: { id: batch.id }, data: { status: "VALIDATED" } });

      for (const part of chunk(parsedRows, 2000)) {
        await tx.overUnderEntry.createMany({
          data: part.map((row) => ({
            batchId: batch.id,
            siteId: actor.siteId,
            lobId: row.lobId,
            date: row.date,
            intervalStartMinute: row.intervalStartMinute,
            intervalEndMinute: row.intervalEndMinute,
            required: row.required,
            scheduled: row.scheduled,
            variance: row.variance,
            derivedBucket: row.derivedBucket,
          })),
        });
      }

      const pairs = [...new Map(parsedRows.map((row) => [`${row.lobId}|${row.dateKey}`, row])).values()];
      const now = new Date();
      let deactivated = 0;
      for (const part of chunk(pairs, 500)) {
        const result = await tx.staffingActivation.updateMany({
          where: { active: true, OR: part.map((row) => ({ lobId: row.lobId, date: row.date })) },
          data: { active: false, deactivatedAt: now },
        });
        deactivated += result.count;
      }
      await tx.staffingActivation.createMany({
        data: pairs.map((row) => ({
          siteId: actor.siteId,
          lobId: row.lobId,
          date: row.date,
          batchId: batch.id,
          active: true,
          activatedAt: now,
        })),
      });

      let recomputed = 0;
      for (const row of pairs) {
        recomputed += await recomputeLobDate(tx, {
          actor,
          siteId: actor.siteId,
          lobId: row.lobId,
          date: row.date,
          reason: `Over/under batch ${batch.id} activated`,
        });
      }

      const committed = await tx.uploadBatch.update({
        where: { id: batch.id },
        data: { status: "COMMITTED", committedAt: now },
      });
      await writeAudit(tx, {
        actorId: actor.id,
        actorRole: actor.role,
        action: "OVER_UNDER_UPLOAD_COMMITTED",
        entityType: "UploadBatch",
        entityId: batch.id,
        siteId: actor.siteId,
        lobId: committed.lobId,
        after: {
          fileName: file.fileName,
          rowCount: validation.rowCount,
          activations: pairs.length,
          deactivatedPrevious: deactivated,
          allocationsRecomputed: recomputed,
        },
      });
      return { batch: committed, entries: parsedRows.length, activations: pairs.length };
    },
    { timeout: 120_000, maxWait: 10_000 },
  );
}

export type RollbackOverUnderResult = { deactivated: number; restored: number };

/**
 * Deactivates this batch's staffing activations and re-activates the most recent previous
 * COMMITTED activation for the same lob+date. Entries are kept as history.
 */
export async function rollbackOverUnderBatch(
  prisma: PrismaClient,
  input: { batchId: string; actor: UploadActor; reason?: string | null },
): Promise<RollbackOverUnderResult> {
  const { batchId, actor } = input;
  return prisma.$transaction(
    async (tx) => {
      const batch = await tx.uploadBatch.findUnique({ where: { id: batchId } });
      if (!batch || batch.kind !== "OVER_UNDER") throw new Error("Over/under batch not found.");
      if (batch.siteId !== actor.siteId) throw new Error("Over/under batch not found.");
      if (batch.status !== "COMMITTED") throw new Error("Only COMMITTED batches can be rolled back.");

      const now = new Date();
      const activations = await tx.staffingActivation.findMany({ where: { batchId, active: true } });
      let restored = 0;
      for (const activation of activations) {
        await tx.staffingActivation.update({
          where: { id: activation.id },
          data: { active: false, deactivatedAt: now },
        });
        const previous = await tx.staffingActivation.findFirst({
          where: {
            lobId: activation.lobId,
            date: activation.date,
            active: false,
            batchId: { not: batchId },
            batch: { status: "COMMITTED" },
          },
          orderBy: { activatedAt: "desc" },
        });
        if (previous) {
          await tx.staffingActivation.update({
            where: { id: previous.id },
            data: { active: true, deactivatedAt: null },
          });
          restored += 1;
        }
      }

      await tx.uploadBatch.update({ where: { id: batchId }, data: { status: "ROLLED_BACK", rolledBackAt: now } });

      for (const activation of activations) {
        await recomputeLobDate(tx, {
          actor,
          siteId: actor.siteId,
          lobId: activation.lobId,
          date: activation.date,
          reason: `Over/under batch ${batchId} rolled back`,
        });
      }

      await writeAudit(tx, {
        actorId: actor.id,
        actorRole: actor.role,
        action: "OVER_UNDER_UPLOAD_ROLLED_BACK",
        entityType: "UploadBatch",
        entityId: batchId,
        siteId: actor.siteId,
        lobId: batch.lobId,
        reason: input.reason ?? null,
        after: { deactivated: activations.length, restored },
      });
      return { deactivated: activations.length, restored };
    },
    { timeout: 120_000, maxWait: 10_000 },
  );
}
