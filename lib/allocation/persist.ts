import type {
  DailyVLAllocation,
  Prisma,
  PrismaClient,
  Role,
  ShiftBucket,
} from "@/generated/prisma/client";
import { writeAudit } from "@/lib/audit";
import { allocateDailyVl, emptyBuckets } from "@/lib/allocation/engine";
import {
  ALLOCATION_STRATEGY,
  BUCKETS,
  type Bucket,
  type BucketCounts,
  type BucketRuleSnapshot,
} from "@/lib/allocation/types";

export type AllocationDb = PrismaClient | Prisma.TransactionClient;

export type AllocationActor = {
  actorId?: string | null;
  actorRole?: Role | null;
};

export type SpareAndCaps = {
  spare: BucketCounts;
  caps: BucketCounts;
  /** Positive variance that could not be mapped to a bucket (derivedBucket NONE). */
  unmappedPositiveVariance: number;
  /** Active staffing batch used for spare, or null when none is active for lob+date. */
  batchId: string | null;
};

export type RecomputeDecision =
  | { action: "RECOMPUTE"; reason: null }
  | { action: "SKIP"; reason: "LOCKED" | "OVERRIDDEN" };

type VarianceLike = { toString(): string } | number | string;

export type VarianceRow = {
  derivedBucket: ShiftBucket;
  variance: VarianceLike;
};

export type ShiftBucketCountRow = {
  bucket: ShiftBucket;
  count: number;
};

function isBucket(value: ShiftBucket): value is Bucket {
  return (BUCKETS as readonly string[]).includes(value);
}

/**
 * Sums positive variance per bucket. Non-positive and non-finite variances are ignored.
 * Positive variance on the NONE bucket is reported separately.
 */
export function aggregateSpare(rows: readonly VarianceRow[]): {
  spare: BucketCounts;
  unmappedPositiveVariance: number;
} {
  const spare = emptyBuckets();
  let unmappedPositiveVariance = 0;
  for (const row of rows) {
    const variance = Number(row.variance);
    if (!Number.isFinite(variance) || variance <= 0) continue;
    if (isBucket(row.derivedBucket)) {
      spare[row.derivedBucket] += variance;
    } else {
      unmappedPositiveVariance += variance;
    }
  }
  return { spare, unmappedPositiveVariance };
}

/** Builds per-bucket caps from shift counts. The NONE bucket is never counted. */
export function aggregateCaps(rows: readonly ShiftBucketCountRow[]): BucketCounts {
  const caps = emptyBuckets();
  for (const row of rows) {
    if (isBucket(row.bucket)) caps[row.bucket] += row.count;
  }
  return caps;
}

/** Locked or manually overridden allocations are never recomputed automatically. */
export function decideRecompute(
  existing: Pick<DailyVLAllocation, "lockedAt" | "mode"> | null | undefined,
): RecomputeDecision {
  if (!existing) return { action: "RECOMPUTE", reason: null };
  if (existing.lockedAt) return { action: "SKIP", reason: "LOCKED" };
  if (existing.mode === "OVERRIDDEN") return { action: "SKIP", reason: "OVERRIDDEN" };
  return { action: "RECOMPUTE", reason: null };
}

export function usedCounts(
  allocation: Pick<DailyVLAllocation, "openerUsed" | "midUsed" | "closerUsed">,
): BucketCounts {
  return {
    OPENER: allocation.openerUsed,
    MID: allocation.midUsed,
    CLOSER: allocation.closerUsed,
  };
}

export async function computeSpareAndCaps(
  prisma: AllocationDb,
  lobId: string,
  date: Date,
): Promise<SpareAndCaps> {
  const activation = await prisma.staffingActivation.findFirst({
    where: { lobId, date, active: true },
    select: { batchId: true },
  });

  const shiftGroups = await prisma.shiftAssignment.groupBy({
    by: ["bucket"],
    where: {
      lobId,
      date,
      voidedAt: null,
      shiftType: { in: ["WORK", "LEAVE"] },
      bucket: { not: "NONE" },
    },
    _count: { _all: true },
  });
  const caps = aggregateCaps(
    shiftGroups.map((group) => ({ bucket: group.bucket, count: group._count._all })),
  );

  if (!activation) {
    return { spare: emptyBuckets(), caps, unmappedPositiveVariance: 0, batchId: null };
  }

  const entries = await prisma.overUnderEntry.findMany({
    where: { batchId: activation.batchId, lobId, date, variance: { gt: 0 } },
    select: { derivedBucket: true, variance: true },
  });
  const { spare, unmappedPositiveVariance } = aggregateSpare(entries);

  return { spare, caps, unmappedPositiveVariance, batchId: activation.batchId };
}

async function loadRuleSnapshots(
  prisma: AllocationDb,
  siteId: string,
  lobId: string,
): Promise<BucketRuleSnapshot[]> {
  const rules = await prisma.bucketRule.findMany({
    where: { siteId, active: true, bucket: { not: "NONE" }, OR: [{ lobId }, { lobId: null }] },
    orderBy: { bucket: "asc" },
  });
  const snapshots: BucketRuleSnapshot[] = [];
  for (const bucket of BUCKETS) {
    // Prefer a LOB-specific rule over a site-wide one.
    const rule =
      rules.find((candidate) => candidate.bucket === bucket && candidate.lobId === lobId) ??
      rules.find((candidate) => candidate.bucket === bucket && candidate.lobId === null);
    if (!rule) continue;
    snapshots.push({
      bucket,
      shiftStartFromMinute: rule.shiftStartFromMinute,
      shiftStartToMinute: rule.shiftStartToMinute,
      coverageStartMinute: rule.coverageStartMinute,
      coverageEndMinute: rule.coverageEndMinute,
    });
  }
  return snapshots;
}

export type RecomputeDailyAllocationInput = AllocationActor & {
  prisma: AllocationDb;
  siteId: string;
  lobId: string;
  leaveTypeId: string;
  date: Date;
  /** Required when no allocation exists yet; otherwise defaults to the stored totalSlots. */
  totalSlots?: number;
  reason?: string | null;
};

export async function recomputeDailyAllocation(
  input: RecomputeDailyAllocationInput,
): Promise<DailyVLAllocation> {
  const { prisma, siteId, lobId, leaveTypeId, date, actorId, actorRole, reason } = input;

  const existing = await prisma.dailyVLAllocation.findUnique({
    where: { lobId_leaveTypeId_date: { lobId, leaveTypeId, date } },
  });

  const decision = decideRecompute(existing);
  if (decision.action === "SKIP" && existing) {
    await writeAudit(prisma, {
      actorId,
      actorRole,
      action: "ALLOCATION_STAFFING_CHANGED_SKIPPED",
      entityType: "DailyVLAllocation",
      entityId: existing.id,
      siteId,
      lobId,
      reason: reason ?? `Staffing changed; recompute skipped (${decision.reason}).`,
      before: {
        skipReason: decision.reason,
        mode: existing.mode,
        lockedAt: existing.lockedAt?.toISOString() ?? null,
        version: existing.version,
      },
    });
    return existing;
  }

  const totalSlots = input.totalSlots ?? existing?.totalSlots;
  if (totalSlots === undefined) {
    throw new Error("totalSlots is required when no allocation exists yet");
  }

  const { spare, caps, unmappedPositiveVariance, batchId } = await computeSpareAndCaps(
    prisma,
    lobId,
    date,
  );
  const rules = await loadRuleSnapshots(prisma, siteId, lobId);
  const floors = existing ? usedCounts(existing) : emptyBuckets();

  const computedAt = new Date();
  const result = allocateDailyVl({
    totalSlots,
    spare,
    caps,
    floors,
    unmappedPositiveVariance,
    rules,
    computedAt: computedAt.toISOString(),
  });

  const explanation = result.explanation as unknown as Prisma.InputJsonValue;
  const computed = {
    totalSlots,
    openerSlots: result.slots.OPENER,
    midSlots: result.slots.MID,
    closerSlots: result.slots.CLOSER,
    shortfall: result.shortfall,
    overAllocatedBy: result.overAllocatedBy,
    understaffed: result.understaffed,
    mode: "AUTO" as const,
    strategy: ALLOCATION_STRATEGY,
    explanation,
    sourceBatchId: batchId,
    lastComputedAt: computedAt,
  };

  const allocation = await prisma.dailyVLAllocation.upsert({
    where: { lobId_leaveTypeId_date: { lobId, leaveTypeId, date } },
    create: { siteId, lobId, leaveTypeId, date, ...computed, version: 1 },
    update: { ...computed, version: { increment: 1 } },
  });

  await writeAudit(prisma, {
    actorId,
    actorRole,
    action: existing ? "ALLOCATION_RECOMPUTED" : "ALLOCATION_COMPUTED",
    entityType: "DailyVLAllocation",
    entityId: allocation.id,
    siteId,
    lobId,
    reason: reason ?? null,
    before: existing
      ? {
          totalSlots: existing.totalSlots,
          slots: {
            OPENER: existing.openerSlots,
            MID: existing.midSlots,
            CLOSER: existing.closerSlots,
          },
          version: existing.version,
        }
      : undefined,
    after: {
      totalSlots: allocation.totalSlots,
      slots: result.slots,
      shortfall: result.shortfall,
      overAllocatedBy: result.overAllocatedBy,
      understaffed: result.understaffed,
      sourceBatchId: batchId,
      version: allocation.version,
    },
  });

  return allocation;
}

/**
 * Recomputes every existing allocation (any leave type) for each active staffing
 * activation of the batch. Allocations that do not exist yet are not created, since
 * totalSlots is unknown here.
 */
export async function recomputeForStaffingBatch(
  prisma: AllocationDb,
  batchId: string,
  actor: AllocationActor,
): Promise<DailyVLAllocation[]> {
  const activations = await prisma.staffingActivation.findMany({
    where: { batchId, active: true },
    orderBy: [{ date: "asc" }, { lobId: "asc" }],
  });

  const results: DailyVLAllocation[] = [];
  for (const activation of activations) {
    const allocations = await prisma.dailyVLAllocation.findMany({
      where: { lobId: activation.lobId, date: activation.date },
      select: { leaveTypeId: true },
      orderBy: { leaveTypeId: "asc" },
    });
    for (const { leaveTypeId } of allocations) {
      results.push(
        await recomputeDailyAllocation({
          prisma,
          siteId: activation.siteId,
          lobId: activation.lobId,
          leaveTypeId,
          date: activation.date,
          actorId: actor.actorId,
          actorRole: actor.actorRole,
          reason: `Staffing batch ${batchId} activated or changed`,
        }),
      );
    }
  }
  return results;
}
