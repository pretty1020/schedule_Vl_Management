import { formatInTimeZone } from "date-fns-tz";
import type {
  Prisma,
  PrismaClient,
  ShiftBucket,
  ShiftType,
  UploadBatch,
} from "@/generated/prisma/client";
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
  classifyShiftStart,
  loadBucketRules,
  minutesInZone,
  parseDateKey,
  rulesForLob,
  type BucketRuleInput,
  type UploadDb,
} from "@/lib/uploads/shared";
import { DEFAULT_TIMEZONE, zonedDateTimeToUtc } from "@/lib/time/timezone";

export const SCHEDULE_HEADERS = ["employee_id", "date", "shift_start", "shift_end", "shift_type"] as const;

const SHIFT_TYPES: readonly ShiftType[] = ["WORK", "RDO", "HOLIDAY", "LEAVE"];
const MAX_SHIFT_MS = 24 * 60 * 60 * 1000;

export type ScheduleUser = {
  id: string;
  lobId: string | null;
  teamId: string | null;
  active: boolean;
};

export type ScheduleContext = {
  siteId: string;
  /** IANA timezone of the site; falls back to Asia/Manila. */
  timezone: string;
  usersByEmployeeId: ReadonlyMap<string, ScheduleUser>;
  bucketRules: readonly BucketRuleInput[];
  /** Scope check for the uploading actor. Omit to allow every row in the site. */
  canUpload?: (target: AccessTarget) => boolean;
};

export type ParsedScheduleRow = {
  userId: string;
  employeeId: string;
  lobId: string;
  teamId: string;
  date: Date;
  dateKey: string;
  shiftStart: Date | null;
  shiftEnd: Date | null;
  shiftType: ShiftType;
  bucket: ShiftBucket;
};

export type ValidatedScheduleRow = {
  rowNumber: number;
  raw: Record<string, string>;
  errors: string[];
  parsed: ParsedScheduleRow | null;
};

export type ScheduleValidation = {
  headerErrors: string[];
  rows: ValidatedScheduleRow[];
  rowCount: number;
  /** Rows with at least one error. */
  errorCount: number;
  ok: boolean;
};

export async function loadScheduleContext(
  db: UploadDb,
  input: { siteId: string; canUpload?: (target: AccessTarget) => boolean },
): Promise<ScheduleContext> {
  const [site, users, bucketRules] = await Promise.all([
    db.site.findUnique({ where: { id: input.siteId }, select: { timezone: true } }),
    db.user.findMany({
      where: { siteId: input.siteId, deletedAt: null },
      select: { id: true, employeeId: true, lobId: true, teamId: true, status: true },
    }),
    loadBucketRules(db, input.siteId),
  ]);
  return {
    siteId: input.siteId,
    timezone: site?.timezone ?? DEFAULT_TIMEZONE,
    usersByEmployeeId: new Map(
      users.map((user) => [
        user.employeeId.toUpperCase(),
        { id: user.id, lobId: user.lobId, teamId: user.teamId, active: user.status === "ACTIVE" },
      ]),
    ),
    bucketRules,
    canUpload: input.canUpload,
  };
}

type InstantResult = { ok: true; date: Date; timeOnly: boolean } | { ok: false; error: string };

/**
 * Accepts a full ISO instant with offset or Z, a local date-time without offset
 * (interpreted in the site timezone), or a bare HH:mm on the row's date.
 */
function parseInstant(value: string, dateKey: string, timeZone: string): InstantResult {
  const withOffset = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})$/i;
  const local = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})(?::\d{2}(?:\.\d+)?)?$/;
  const timeOnly = /^\d{2}:\d{2}$/;

  let date: Date;
  let isTimeOnly = false;
  const localMatch = local.exec(value);
  if (withOffset.test(value)) {
    date = new Date(value);
  } else if (localMatch) {
    date = zonedDateTimeToUtc(localMatch[1], localMatch[2], timeZone);
  } else if (timeOnly.test(value)) {
    date = zonedDateTimeToUtc(dateKey, value, timeZone);
    isTimeOnly = true;
  } else {
    return { ok: false, error: `"${value}" is not an ISO date-time (e.g. ${dateKey}T08:00:00+08:00).` };
  }
  if (Number.isNaN(date.getTime())) return { ok: false, error: `"${value}" is not a valid date-time.` };
  return { ok: true, date, timeOnly: isTimeOnly };
}

export function validateScheduleRows(rows: readonly string[][], context: ScheduleContext): ScheduleValidation {
  const { headerErrors, records } = csvToRecords(rows, SCHEDULE_HEADERS);
  if (headerErrors.length === 0 && records.length === 0) headerErrors.push("The file has no data rows.");
  if (records.length > MAX_UPLOAD_ROWS) {
    headerErrors.push(`The file has ${records.length} rows; the limit is ${MAX_UPLOAD_ROWS}.`);
  }
  if (headerErrors.length > 0) {
    return { headerErrors, rows: [], rowCount: 0, errorCount: 0, ok: false };
  }

  const tz = context.timezone || DEFAULT_TIMEZONE;
  const seen = new Set<string>();
  const validated: ValidatedScheduleRow[] = records.map(({ rowNumber, values }) => {
    const errors: string[] = [];
    const employeeId = values.employee_id;

    const user = employeeId ? context.usersByEmployeeId.get(employeeId.toUpperCase()) : undefined;
    if (!employeeId) errors.push("employee_id is required.");
    else if (!user) errors.push(`Unknown employee_id "${employeeId}" for this site.`);
    else if (!user.active) errors.push(`Employee "${employeeId}" is not active.`);
    else if (!user.lobId || !user.teamId) errors.push(`Employee "${employeeId}" has no LOB or team assignment.`);
    else if (
      context.canUpload &&
      !context.canUpload({ siteId: context.siteId, lobId: user.lobId, teamId: user.teamId })
    ) {
      errors.push(`You are not permitted to upload schedules for employee "${employeeId}".`);
    }

    const date = parseDateKey(values.date);
    if (!date) errors.push(`date "${values.date}" must be a valid YYYY-MM-DD date.`);

    const shiftTypeRaw = values.shift_type.toUpperCase();
    const shiftType = SHIFT_TYPES.find((type) => type === shiftTypeRaw);
    if (!shiftType) errors.push(`shift_type "${values.shift_type}" must be one of ${SHIFT_TYPES.join(", ")}.`);

    if (employeeId && date) {
      const key = `${employeeId.toUpperCase()}|${values.date}`;
      if (seen.has(key)) errors.push(`Duplicate row for employee_id "${employeeId}" on ${values.date}.`);
      seen.add(key);
    }

    let shiftStart: Date | null = null;
    let shiftEnd: Date | null = null;
    const hasStart = values.shift_start !== "";
    const hasEnd = values.shift_end !== "";
    if (hasStart !== hasEnd) {
      errors.push("shift_start and shift_end must both be provided or both be empty.");
    } else if (shiftType === "WORK" && !hasStart) {
      errors.push("shift_start and shift_end are required for WORK shifts.");
    } else if (hasStart && hasEnd && date) {
      const start = parseInstant(values.shift_start, values.date, tz);
      const end = parseInstant(values.shift_end, values.date, tz);
      if (!start.ok) errors.push(`shift_start: ${start.error}`);
      if (!end.ok) errors.push(`shift_end: ${end.error}`);
      if (start.ok && end.ok) {
        let endDate = end.date;
        // A bare HH:mm end at or before the start means the shift crosses midnight.
        if (end.timeOnly && endDate.getTime() <= start.date.getTime()) {
          endDate = new Date(endDate.getTime() + MAX_SHIFT_MS);
        }
        const startDay = formatInTimeZone(start.date, tz, "yyyy-MM-dd");
        if (startDay !== values.date) {
          errors.push(`shift_start falls on ${startDay} in ${tz}, but date is ${values.date}.`);
        } else if (endDate.getTime() <= start.date.getTime()) {
          errors.push("shift_end must be after shift_start.");
        } else if (endDate.getTime() - start.date.getTime() > MAX_SHIFT_MS) {
          errors.push("A shift cannot be longer than 24 hours.");
        } else {
          shiftStart = start.date;
          shiftEnd = endDate;
        }
      }
    }

    let parsed: ParsedScheduleRow | null = null;
    if (errors.length === 0 && user && user.lobId && user.teamId && date && shiftType) {
      const bucket: ShiftBucket =
        shiftStart && (shiftType === "WORK" || shiftType === "LEAVE")
          ? classifyShiftStart(minutesInZone(shiftStart, tz), rulesForLob(context.bucketRules, user.lobId))
          : "NONE";
      parsed = {
        userId: user.id,
        employeeId,
        lobId: user.lobId,
        teamId: user.teamId,
        date,
        dateKey: values.date,
        shiftStart,
        shiftEnd,
        shiftType,
        bucket,
      };
    }

    return { rowNumber, raw: values, errors, parsed };
  });

  const errorCount = validated.filter((row) => row.errors.length > 0).length;
  return {
    headerErrors: [],
    rows: validated,
    rowCount: validated.length,
    errorCount,
    ok: errorCount === 0,
  };
}

function snapshot(shift: {
  date: Date;
  shiftStart: Date | null;
  shiftEnd: Date | null;
  shiftType: ShiftType;
  bucket: ShiftBucket;
}): Prisma.InputJsonValue {
  return {
    date: shift.date.toISOString().slice(0, 10),
    shiftStart: shift.shiftStart?.toISOString() ?? null,
    shiftEnd: shift.shiftEnd?.toISOString() ?? null,
    shiftType: shift.shiftType,
    bucket: shift.bucket,
  };
}

export type CommitScheduleResult = { batch: UploadBatch; created: number; superseded: number };

/**
 * Commits a fully valid schedule file in one transaction:
 * PENDING -> VALIDATED -> COMMITTED. Previous live shifts for the same user+date are
 * soft-voided (with revision rows so rollback can restore them) and new UPLOAD shifts are written.
 */
export async function commitScheduleBatch(
  prisma: PrismaClient,
  input: { actor: UploadActor; file: UploadFileMeta; validation: ScheduleValidation },
): Promise<CommitScheduleResult> {
  const { actor, file, validation } = input;
  if (!validation.ok || validation.rowCount === 0) {
    throw new Error("Cannot commit a schedule batch that failed validation.");
  }
  const parsedRows = validation.rows.flatMap((row) => (row.parsed ? [row.parsed] : []));

  return prisma.$transaction(
    async (tx) => {
      const batch = await tx.uploadBatch.create({
        data: {
          kind: "SCHEDULE",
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

      // Soft-void previous live shifts for the same users+dates.
      const now = new Date();
      const pairKeys = new Set(parsedRows.map((row) => `${row.userId}|${row.dateKey}`));
      const userIds = [...new Set(parsedRows.map((row) => row.userId))];
      const dates = [...new Map(parsedRows.map((row) => [row.dateKey, row.date])).values()];
      const candidates = await tx.shiftAssignment.findMany({
        where: { userId: { in: userIds }, date: { in: dates }, voidedAt: null },
      });
      const superseded = candidates.filter((shift) =>
        pairKeys.has(`${shift.userId}|${shift.date.toISOString().slice(0, 10)}`),
      );
      for (const part of chunk(superseded, 1000)) {
        await tx.shiftAssignment.updateMany({
          where: { id: { in: part.map((shift) => shift.id) } },
          data: { voidedAt: now },
        });
        await tx.shiftAssignmentRevision.createMany({
          data: part.map((shift) => ({
            assignmentId: shift.id,
            batchId: batch.id,
            actorId: actor.id,
            action: "UPLOAD_SUPERSEDED",
            before: { ...(snapshot(shift) as Record<string, unknown>), source: shift.source } as Prisma.InputJsonValue,
          })),
        });
      }

      let created = 0;
      for (const part of chunk(parsedRows, 1000)) {
        const inserted = await tx.shiftAssignment.createManyAndReturn({
          data: part.map((row) => ({
            userId: row.userId,
            siteId: actor.siteId,
            lobId: row.lobId,
            teamId: row.teamId,
            date: row.date,
            shiftStart: row.shiftStart,
            shiftEnd: row.shiftEnd,
            shiftType: row.shiftType,
            bucket: row.bucket,
            source: "UPLOAD" as const,
            uploadBatchId: batch.id,
          })),
        });
        created += inserted.length;
        await tx.shiftAssignmentRevision.createMany({
          data: inserted.map((shift) => ({
            assignmentId: shift.id,
            batchId: batch.id,
            actorId: actor.id,
            action: "UPLOAD_CREATED",
            after: snapshot(shift),
          })),
        });
      }

      const committed = await tx.uploadBatch.update({
        where: { id: batch.id },
        data: { status: "COMMITTED", committedAt: now },
      });
      await writeAudit(tx, {
        actorId: actor.id,
        actorRole: actor.role,
        action: "SCHEDULE_UPLOAD_COMMITTED",
        entityType: "UploadBatch",
        entityId: batch.id,
        siteId: actor.siteId,
        lobId: committed.lobId,
        after: { fileName: file.fileName, rowCount: validation.rowCount, created, superseded: superseded.length },
      });
      return { batch: committed, created, superseded: superseded.length };
    },
    { timeout: 120_000, maxWait: 10_000 },
  );
}

export type RollbackScheduleResult = { voided: number; restored: number };

/**
 * Voids every live shift written by the batch and restores the shifts it superseded,
 * unless another live shift now occupies that user+date.
 */
export async function rollbackScheduleBatch(
  prisma: PrismaClient,
  input: { batchId: string; actor: UploadActor; reason?: string | null },
): Promise<RollbackScheduleResult> {
  const { batchId, actor } = input;
  return prisma.$transaction(
    async (tx) => {
      const batch = await tx.uploadBatch.findUnique({ where: { id: batchId } });
      if (!batch || batch.kind !== "SCHEDULE") throw new Error("Schedule batch not found.");
      if (batch.siteId !== actor.siteId) throw new Error("Schedule batch not found.");
      if (batch.status !== "COMMITTED") throw new Error("Only COMMITTED batches can be rolled back.");

      const now = new Date();
      const live = await tx.shiftAssignment.findMany({
        where: { uploadBatchId: batchId, voidedAt: null },
        select: { id: true },
      });
      for (const part of chunk(live, 1000)) {
        await tx.shiftAssignment.updateMany({
          where: { id: { in: part.map((shift) => shift.id) } },
          data: { voidedAt: now },
        });
        await tx.shiftAssignmentRevision.createMany({
          data: part.map((shift) => ({
            assignmentId: shift.id,
            batchId,
            actorId: actor.id,
            action: "UPLOAD_ROLLED_BACK",
          })),
        });
      }

      const supersededRevisions = await tx.shiftAssignmentRevision.findMany({
        where: { batchId, action: "UPLOAD_SUPERSEDED" },
        select: { assignmentId: true },
      });
      const candidates = await tx.shiftAssignment.findMany({
        where: { id: { in: supersededRevisions.map((revision) => revision.assignmentId) }, voidedAt: { not: null } },
      });
      const occupied = new Set<string>();
      if (candidates.length > 0) {
        const liveNow = await tx.shiftAssignment.findMany({
          where: {
            userId: { in: [...new Set(candidates.map((shift) => shift.userId))] },
            date: { in: [...new Map(candidates.map((shift) => [shift.date.getTime(), shift.date])).values()] },
            voidedAt: null,
          },
          select: { userId: true, date: true },
        });
        for (const shift of liveNow) occupied.add(`${shift.userId}|${shift.date.getTime()}`);
      }
      const restorable = candidates.filter((shift) => {
        const key = `${shift.userId}|${shift.date.getTime()}`;
        if (occupied.has(key)) return false;
        occupied.add(key);
        return true;
      });
      for (const part of chunk(restorable, 1000)) {
        await tx.shiftAssignment.updateMany({
          where: { id: { in: part.map((shift) => shift.id) } },
          data: { voidedAt: null },
        });
        await tx.shiftAssignmentRevision.createMany({
          data: part.map((shift) => ({
            assignmentId: shift.id,
            batchId,
            actorId: actor.id,
            action: "UPLOAD_ROLLBACK_RESTORED",
            after: snapshot(shift),
          })),
        });
      }

      await tx.uploadBatch.update({ where: { id: batchId }, data: { status: "ROLLED_BACK", rolledBackAt: now } });
      await writeAudit(tx, {
        actorId: actor.id,
        actorRole: actor.role,
        action: "SCHEDULE_UPLOAD_ROLLED_BACK",
        entityType: "UploadBatch",
        entityId: batchId,
        siteId: actor.siteId,
        lobId: batch.lobId,
        reason: input.reason ?? null,
        after: { voided: live.length, restored: restorable.length },
      });
      return { voided: live.length, restored: restorable.length };
    },
    { timeout: 120_000, maxWait: 10_000 },
  );
}
