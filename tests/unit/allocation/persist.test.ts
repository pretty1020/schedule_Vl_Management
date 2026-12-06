import { describe, expect, it } from "vitest";
import {
  aggregateCaps,
  aggregateSpare,
  allocateDailyVl,
  decideRecompute,
  usedCounts,
} from "@/lib/allocation";

describe("aggregateSpare", () => {
  it("sums only positive variance by bucket", () => {
    const { spare, unmappedPositiveVariance } = aggregateSpare([
      { derivedBucket: "OPENER", variance: 2.5 },
      { derivedBucket: "OPENER", variance: "1.25" },
      { derivedBucket: "OPENER", variance: -4 },
      { derivedBucket: "MID", variance: 0 },
      { derivedBucket: "CLOSER", variance: { toString: () => "3" } },
    ]);
    expect(spare).toEqual({ OPENER: 3.75, MID: 0, CLOSER: 3 });
    expect(unmappedPositiveVariance).toBe(0);
  });

  it("reports NONE bucket variance as unmapped and ignores non-finite values", () => {
    const { spare, unmappedPositiveVariance } = aggregateSpare([
      { derivedBucket: "NONE", variance: 1.5 },
      { derivedBucket: "NONE", variance: -1 },
      { derivedBucket: "MID", variance: "not-a-number" },
    ]);
    expect(spare).toEqual({ OPENER: 0, MID: 0, CLOSER: 0 });
    expect(unmappedPositiveVariance).toBe(1.5);
  });

  it("returns zeros for no rows", () => {
    expect(aggregateSpare([]).spare).toEqual({ OPENER: 0, MID: 0, CLOSER: 0 });
  });
});

describe("aggregateCaps", () => {
  it("counts bucketed shifts and excludes NONE", () => {
    expect(
      aggregateCaps([
        { bucket: "OPENER", count: 4 },
        { bucket: "CLOSER", count: 2 },
        { bucket: "NONE", count: 9 },
      ]),
    ).toEqual({ OPENER: 4, MID: 0, CLOSER: 2 });
  });
});

describe("decideRecompute", () => {
  it("recomputes when no allocation exists", () => {
    expect(decideRecompute(null)).toEqual({ action: "RECOMPUTE", reason: null });
  });

  it("recomputes unlocked AUTO allocations", () => {
    expect(decideRecompute({ lockedAt: null, mode: "AUTO" }).action).toBe("RECOMPUTE");
  });

  it("skips OVERRIDDEN allocations", () => {
    expect(decideRecompute({ lockedAt: null, mode: "OVERRIDDEN" })).toEqual({
      action: "SKIP",
      reason: "OVERRIDDEN",
    });
  });

  it("skips locked allocations, even in AUTO mode", () => {
    expect(decideRecompute({ lockedAt: new Date(), mode: "AUTO" })).toEqual({
      action: "SKIP",
      reason: "LOCKED",
    });
  });
});

describe("used counters as floors", () => {
  it("never shrinks a bucket below used", () => {
    const floors = usedCounts({ openerUsed: 3, midUsed: 1, closerUsed: 0 });
    const result = allocateDailyVl({
      totalSlots: 4,
      spare: { OPENER: 0.5, MID: 5, CLOSER: 5 },
      caps: { OPENER: 10, MID: 10, CLOSER: 10 },
      floors,
      computedAt: "2026-12-06T00:00:00.000Z",
    });
    expect(result.slots.OPENER).toBeGreaterThanOrEqual(3);
    expect(result.slots.MID).toBeGreaterThanOrEqual(1);
    expect(result.explanation.strategy).toBe("LARGEST_REMAINDER_V1");
  });
});
