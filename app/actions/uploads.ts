"use server";

import { createHash } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db/prisma";
import { requirePermission, type SessionUser } from "@/lib/auth/guard";
import { hasPermission, scopeAllows, type AccessTarget } from "@/lib/auth/permissions";
import { grantsFor } from "@/lib/scope";
import { log } from "@/lib/logging/logger";
import { parseCsv } from "@/lib/uploads/csv";
import {
  recordFailedBatch,
  type ReportableRow,
  type UploadActor,
  type UploadFileMeta,
} from "@/lib/uploads/batch";
import { MAX_UPLOAD_BYTES } from "@/lib/uploads/shared";
import {
  commitScheduleBatch,
  loadScheduleContext,
  rollbackScheduleBatch,
  validateScheduleRows,
} from "@/lib/uploads/schedule";
import {
  commitOverUnderBatch,
  loadOverUnderContext,
  rollbackOverUnderBatch,
  validateOverUnderRows,
} from "@/lib/uploads/over-under";
import { enqueueNotification } from "@/lib/notifications/send";

const UPLOADS_PATH = "/console/uploads";

function finish(tone: "ok" | "error", message: string): never {
  revalidatePath(UPLOADS_PATH);
  redirect(`${UPLOADS_PATH}?status=${tone}&message=${encodeURIComponent(message)}`);
}

function toActor(user: SessionUser): UploadActor {
  return { id: user.id, role: user.role, siteId: user.siteId };
}

type ReadFile =
  | { ok: true; text: string; meta: UploadFileMeta }
  | { ok: false; error: string };

async function readUpload(formData: FormData): Promise<ReadFile> {
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { ok: false, error: "Choose a non-empty CSV file." };
  if (file.size > MAX_UPLOAD_BYTES) {
    return { ok: false, error: `File is too large (limit ${MAX_UPLOAD_BYTES / 1024 / 1024} MB).` };
  }
  const text = await file.text();
  return {
    ok: true,
    text,
    meta: {
      fileName: file.name.slice(0, 200) || "upload.csv",
      contentType: file.type || "text/csv",
      byteSize: file.size,
      checksumSha256: createHash("sha256").update(text).digest("hex"),
    },
  };
}

type ParsedCsv = { ok: true; rows: string[][] } | { ok: false; error: string };

function safeParseCsv(text: string): ParsedCsv {
  try {
    return { ok: true, rows: parseCsv(text) };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Could not parse the CSV file." };
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Unexpected error.";
}

async function scopeCheckerFor(user: SessionUser): Promise<(target: AccessTarget) => boolean> {
  const { grants, unrestricted } = await grantsFor(user.id, user.role);
  return (target) => scopeAllows(grants, target, unrestricted);
}

export async function uploadScheduleAction(formData: FormData): Promise<void> {
  const user = await requirePermission("schedule:upload");
  const actor = toActor(user);

  if (String(formData.get("confirmReplace") ?? "") !== "1") {
    finish("error", "Confirm that this upload replaces existing schedules for the covered dates.");
  }

  const upload = await readUpload(formData);
  if (!upload.ok) finish("error", upload.error);

  const parsed = safeParseCsv(upload.text);
  if (!parsed.ok) {
    await recordFailedBatch(prisma, {
      kind: "SCHEDULE",
      status: "REJECTED",
      actor,
      file: upload.meta,
      headerErrors: [parsed.error],
    });
    finish("error", `Schedule upload rejected: ${parsed.error}`);
  }

  const context = await loadScheduleContext(prisma, {
    siteId: actor.siteId,
    canUpload: await scopeCheckerFor(user),
  });
  const validation = validateScheduleRows(parsed.rows, context);

  if (!validation.ok) {
    const rows: ReportableRow[] = validation.rows;
    await recordFailedBatch(prisma, {
      kind: "SCHEDULE",
      status: "REJECTED",
      actor,
      file: upload.meta,
      headerErrors: validation.headerErrors,
      rows,
    });
    const problems = validation.headerErrors.length + validation.errorCount;
    finish("error", `Schedule upload rejected: ${problems} problem(s). Nothing was saved except the rejected batch record.`);
  }

  let summary: string;
  let created = 0;
  let superseded = 0;
  try {
    const result = await commitScheduleBatch(prisma, { actor, file: upload.meta, validation });
    created = result.created;
    superseded = result.superseded;
    summary = `Schedule committed: ${result.created} shift(s) written, ${result.superseded} previous shift(s) replaced.`;
  } catch (error) {
    log("error", "schedule_upload_failed", { message: errorMessage(error) });
    await recordFailedBatch(prisma, {
      kind: "SCHEDULE",
      status: "FAILED",
      actor,
      file: upload.meta,
      rows: validation.rows,
      failureMessage: `Commit failed: ${errorMessage(error)}`,
    });
    finish("error", "Schedule upload failed while saving. No schedule changes were applied.");
  }

  const parsedShifts = validation.rows.flatMap((row) => (row.parsed ? [row.parsed] : []));
  const affectedUserIds = [...new Set(parsedShifts.map((row) => row.userId))];
  const dateKeys = [...new Set(parsedShifts.map((row) => row.dateKey))].sort();
  const weekLabel =
    dateKeys.length > 0 ? `${dateKeys[0]} → ${dateKeys[dateKeys.length - 1]}` : "uploaded week";

  const opsLeaders = await prisma.user.findMany({
    where: {
      siteId: actor.siteId,
      role: "OPS_LEADER",
      status: "ACTIVE",
      deletedAt: null,
    },
    select: { id: true },
  });

  const notifyIds = [...new Set([...affectedUserIds, ...opsLeaders.map((row) => row.id)])];
  await Promise.all(
    notifyIds.map((userId) =>
      enqueueNotification({
        userId,
        template: "schedule.published",
        subject: "Schedule published for your week",
        body: opsLeaders.some((lead) => lead.id === userId)
          ? `Scheduling published ${created} shift(s) (${superseded} replaced) covering ${weekLabel}. Review Team schedules and Weekly staffing.`
          : `Your schedule was updated for ${weekLabel}. Open My schedule to review.`,
        entityType: "UploadBatch",
        entityId: `${actor.siteId}:${weekLabel}:${created}`,
        idempotencyKey: `schedule-published-${actor.siteId}-${userId}-${upload.meta.checksumSha256}`,
        channel: "IN_APP",
      }),
    ),
  );

  // Refresh over/under for every LOB+date touched so org/team staffing views stay current.
  const { recomputeOuForLobDate } = await import("@/lib/staffing/recompute-ou");
  const lobDates = new Map<string, { lobId: string; date: Date }>();
  for (const row of parsedShifts) {
    const key = `${row.lobId}|${row.dateKey}`;
    if (!lobDates.has(key)) {
      const [y, m, d] = row.dateKey.split("-").map(Number);
      lobDates.set(key, { lobId: row.lobId, date: new Date(Date.UTC(y, m - 1, d)) });
    }
  }
  let ouDays = 0;
  for (const pair of lobDates.values()) {
    const result = await recomputeOuForLobDate({
      siteId: actor.siteId,
      lobId: pair.lobId,
      date: pair.date,
      actorId: actor.id,
      actorRole: actor.role,
      reason: "Schedule upload refresh",
    });
    if (result) ouDays += 1;
  }

  revalidatePath("/notifications");
  revalidatePath("/schedule");
  revalidatePath("/console/team-schedules");
  revalidatePath("/console/staffing");
  finish(
    "ok",
    `${summary} Over/under refreshed for ${ouDays} day(s). Notified ${notifyIds.length} people.`,
  );
}

export async function uploadOverUnderAction(formData: FormData): Promise<void> {
  const user = await requirePermission("staffing:upload");
  const actor = toActor(user);

  if (String(formData.get("confirmReplace") ?? "") !== "1") {
    finish("error", "Confirm that this upload replaces active over/under for the covered LOBs and dates.");
  }

  const upload = await readUpload(formData);
  if (!upload.ok) finish("error", upload.error);

  const parsed = safeParseCsv(upload.text);
  if (!parsed.ok) {
    await recordFailedBatch(prisma, {
      kind: "OVER_UNDER",
      status: "REJECTED",
      actor,
      file: upload.meta,
      headerErrors: [parsed.error],
    });
    finish("error", `Over/under upload rejected: ${parsed.error}`);
  }

  const context = await loadOverUnderContext(prisma, {
    siteId: actor.siteId,
    canUpload: await scopeCheckerFor(user),
  });
  const validation = validateOverUnderRows(parsed.rows, context);

  if (!validation.ok) {
    const rows: ReportableRow[] = validation.rows;
    await recordFailedBatch(prisma, {
      kind: "OVER_UNDER",
      status: "REJECTED",
      actor,
      file: upload.meta,
      headerErrors: validation.headerErrors,
      rows,
    });
    const problems = validation.headerErrors.length + validation.errorCount;
    finish("error", `Over/under upload rejected: ${problems} problem(s). Nothing was activated.`);
  }

  let summary: string;
  try {
    const result = await commitOverUnderBatch(prisma, { actor, file: upload.meta, validation });
    summary = `Over/under committed: ${result.entries} interval(s), ${result.activations} lob-day activation(s).`;
  } catch (error) {
    log("error", "over_under_upload_failed", { message: errorMessage(error) });
    await recordFailedBatch(prisma, {
      kind: "OVER_UNDER",
      status: "FAILED",
      actor,
      file: upload.meta,
      rows: validation.rows,
      failureMessage: `Commit failed: ${errorMessage(error)}`,
    });
    finish("error", "Over/under upload failed while saving. No staffing changes were applied.");
  }
  revalidatePath("/console/staffing");
  revalidatePath("/console/schedule-changes");
  finish("ok", `${summary} Active over/under replaced for covered LOBs and dates across the organization.`);
}

export async function rollbackBatchAction(formData: FormData): Promise<void> {
  const batchId = String(formData.get("batchId") ?? "");
  if (!batchId) finish("error", "Missing batch id.");

  const batch = await prisma.uploadBatch.findUnique({
    where: { id: batchId },
    select: { id: true, kind: true, status: true, siteId: true, lobId: true, uploadedById: true },
  });
  if (!batch) finish("error", "Batch not found.");

  const permission =
    batch.kind === "SCHEDULE" ? "schedule:upload" : batch.kind === "OVER_UNDER" ? "staffing:upload" : null;
  if (!permission) finish("error", "This batch type cannot be rolled back here.");

  const user = await requirePermission(permission);
  if (batch.siteId !== user.siteId || !hasPermission(user.role, permission)) {
    finish("error", "Batch not found.");
  }
  if (batch.status !== "COMMITTED") finish("error", "Only COMMITTED batches can be rolled back.");

  const canAccess = await scopeCheckerFor(user);
  if (batch.uploadedById !== user.id && !canAccess({ siteId: batch.siteId, lobId: batch.lobId })) {
    finish("error", "You are not permitted to roll back this batch.");
  }

  const actor = toActor(user);
  const reason = String(formData.get("reason") ?? "").trim() || null;
  let summary: string;
  try {
    if (batch.kind === "SCHEDULE") {
      const result = await rollbackScheduleBatch(prisma, { batchId, actor, reason });
      summary = `Schedule batch rolled back: ${result.voided} shift(s) voided, ${result.restored} previous shift(s) restored.`;
    } else {
      const result = await rollbackOverUnderBatch(prisma, { batchId, actor, reason });
      summary = `Over/under batch rolled back: ${result.deactivated} activation(s) deactivated, ${result.restored} previous restored.`;
    }
  } catch (error) {
    log("error", "upload_rollback_failed", { batchId, message: errorMessage(error) });
    finish("error", `Rollback failed: ${errorMessage(error)}`);
  }
  finish("ok", summary);
}
