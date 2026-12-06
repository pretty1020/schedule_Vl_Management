import {
  ALLOCATION_STRATEGY,
  BUCKETS,
  DEFAULT_TIE_BREAK,
  type AllocationInput,
  type AllocationResult,
  type Bucket,
  type BucketCounts,
} from "@/lib/allocation/types";

const EPSILON = 1e-9;

export function emptyBuckets(): BucketCounts {
  return { OPENER: 0, MID: 0, CLOSER: 0 };
}

export function sumBuckets(counts: BucketCounts): number {
  return counts.OPENER + counts.MID + counts.CLOSER;
}

function assertNonNegativeInteger(name: string, value: number) {
  if (!Number.isInteger(value) || value < 0) {
    throw new Error(`${name} must be a non-negative integer`);
  }
}

function normalizeTieBreak(tieBreak: Bucket[] | undefined, warnings: string[]): Bucket[] {
  if (!tieBreak) return [...DEFAULT_TIE_BREAK];
  const unique = new Set(tieBreak);
  const valid =
    tieBreak.length === BUCKETS.length &&
    unique.size === BUCKETS.length &&
    BUCKETS.every((bucket) => unique.has(bucket));
  if (!valid) {
    warnings.push("Invalid tie-break order. Using Opener, Mid, Closer.");
    return [...DEFAULT_TIE_BREAK];
  }
  return [...tieBreak];
}

/**
 * Largest-remainder split of `seats` by weight, capped by headroom.
 * Buckets that exceed headroom are fixed and the remainder is rerun.
 * Seats that cannot be placed stay unassigned for the caller to record as shortfall.
 */
function hamilton(
  seats: number,
  weights: BucketCounts,
  headroom: BucketCounts,
  pool: Bucket[],
  tieBreak: Bucket[],
): BucketCounts {
  const result = emptyBuckets();
  let group = [...pool];
  let unassigned = seats;

  while (unassigned > 0 && group.length > 0) {
    const weightSum = group.reduce((sum, bucket) => sum + weights[bucket], 0);
    if (weightSum <= EPSILON) break;

    const raw = new Map<Bucket, number>();
    for (const bucket of group) {
      raw.set(bucket, (unassigned * weights[bucket]) / weightSum);
    }

    const give = emptyBuckets();
    for (const bucket of group) {
      give[bucket] = Math.floor(raw.get(bucket) ?? 0);
    }

    let leftover = unassigned - group.reduce((sum, bucket) => sum + give[bucket], 0);
    const order = [...group].sort((left, right) => {
      const leftFraction = (raw.get(left) ?? 0) - Math.floor(raw.get(left) ?? 0);
      const rightFraction = (raw.get(right) ?? 0) - Math.floor(raw.get(right) ?? 0);
      if (Math.abs(rightFraction - leftFraction) > EPSILON) {
        return rightFraction - leftFraction;
      }
      return tieBreak.indexOf(left) - tieBreak.indexOf(right);
    });

    for (const bucket of order) {
      if (leftover <= 0) break;
      give[bucket] += 1;
      leftover -= 1;
    }

    const capped = group.filter((bucket) => give[bucket] > headroom[bucket]);
    if (capped.length === 0) {
      for (const bucket of group) result[bucket] += give[bucket];
      break;
    }

    for (const bucket of capped) {
      result[bucket] = headroom[bucket];
    }
    group = group.filter((bucket) => !capped.includes(bucket));
    unassigned = seats - sumBuckets(result);
  }

  return result;
}

export function allocateDailyVl(input: AllocationInput): AllocationResult {
  assertNonNegativeInteger("totalSlots", input.totalSlots);
  for (const bucket of BUCKETS) {
    assertNonNegativeInteger(`caps.${bucket}`, input.caps[bucket]);
    assertNonNegativeInteger(`floors.${bucket}`, input.floors[bucket]);
    if (!Number.isFinite(input.spare[bucket])) {
      throw new Error(`spare.${bucket} must be a finite number`);
    }
  }

  const warnings: string[] = [];
  const tieBreak = normalizeTieBreak(input.tieBreak, warnings);
  const spare = emptyBuckets();
  for (const bucket of BUCKETS) {
    if (input.spare[bucket] < 0) {
      warnings.push(`${bucket} negative spare was treated as 0.`);
      spare[bucket] = 0;
    } else {
      spare[bucket] = input.spare[bucket];
    }
  }

  const caps = { ...input.caps };
  const floors = { ...input.floors };
  for (const bucket of BUCKETS) {
    if (floors[bucket] > caps[bucket]) {
      warnings.push(`${bucket} approved leaves exceed scheduled agents.`);
    }
  }

  const slots = emptyBuckets();
  const spareSum = sumBuckets(spare);
  const floorSum = sumBuckets(floors);
  let understaffed = spareSum <= EPSILON;

  if (floorSum > input.totalSlots) {
    for (const bucket of BUCKETS) slots[bucket] = floors[bucket];
    warnings.push("Approved leaves exceed totalSlots; slots kept at approved counts.");
  } else if (understaffed) {
    for (const bucket of BUCKETS) slots[bucket] = floors[bucket];
    warnings.push("Understaffed, VL not recommended");
  } else {
    const remaining = input.totalSlots - floorSum;
    const headroom = emptyBuckets();
    const pool: Bucket[] = [];
    for (const bucket of BUCKETS) {
      headroom[bucket] = Math.max(0, caps[bucket] - floors[bucket]);
      if (spare[bucket] > EPSILON && headroom[bucket] > 0) pool.push(bucket);
    }

    if (remaining === 0) {
      for (const bucket of BUCKETS) slots[bucket] = floors[bucket];
      if (input.totalSlots === 0) warnings.push("No VL slots were opened.");
    } else if (pool.length === 0) {
      for (const bucket of BUCKETS) slots[bucket] = floors[bucket];
      warnings.push("Spare capacity is only in buckets with no remaining headroom.");
    } else {
      const distributed = hamilton(remaining, spare, headroom, pool, tieBreak);
      for (const bucket of BUCKETS) slots[bucket] = floors[bucket] + distributed[bucket];
    }
  }

  const slotSum = sumBuckets(slots);
  const shortfall = Math.max(0, input.totalSlots - slotSum);
  const overAllocatedBy = Math.max(0, slotSum - input.totalSlots);
  if (shortfall > 0) {
    warnings.push(
      `${shortfall} slot${shortfall === 1 ? "" : "s"} could not be placed within spare capacity and bucket caps.`,
    );
  }

  const explanation = {
    strategy: ALLOCATION_STRATEGY,
    computedAt: input.computedAt ?? new Date().toISOString(),
    tieBreak,
    rules: input.rules ?? [],
    inputs: {
      totalSlots: input.totalSlots,
      spare,
      caps,
      floors,
      unmappedPositiveVariance: input.unmappedPositiveVariance ?? 0,
    },
    result: { slots, shortfall, overAllocatedBy, understaffed },
    warnings,
  } as const;

  return { slots, shortfall, overAllocatedBy, understaffed, warnings, explanation };
}
