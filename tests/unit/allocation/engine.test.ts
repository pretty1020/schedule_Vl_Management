import { describe, expect, it } from "vitest";
import { allocateDailyVl, sumBuckets } from "@/lib/allocation";

const openCaps = { OPENER: 20, MID: 20, CLOSER: 20 };
const zeroFloors = { OPENER: 0, MID: 0, CLOSER: 0 };

function expectConserved(totalSlots: number, result: ReturnType<typeof allocateDailyVl>) {
  expect(sumBuckets(result.slots) + result.shortfall - result.overAllocatedBy).toBe(totalSlots);
}

describe("allocateDailyVl", () => {
  it("splits 10 slots into 6/2/2 when spare matches", () => {
    const result = allocateDailyVl({
      totalSlots: 10,
      spare: { OPENER: 6, MID: 2, CLOSER: 2 },
      caps: openCaps,
      floors: zeroFloors,
      computedAt: "2026-12-04T00:00:00.000Z",
    });
    expect(result.slots).toEqual({ OPENER: 6, MID: 2, CLOSER: 2 });
    expect(result.shortfall).toBe(0);
    expect(result.understaffed).toBe(false);
    expectConserved(10, result);
  });

  it("uses largest remainder and the opener-mid-closer tie break", () => {
    const result = allocateDailyVl({
      totalSlots: 5,
      spare: { OPENER: 1, MID: 1, CLOSER: 1 },
      caps: openCaps,
      floors: zeroFloors,
    });
    expect(result.slots).toEqual({ OPENER: 2, MID: 2, CLOSER: 1 });
    expectConserved(5, result);
  });

  it("stops at the bucket caps and flags the shortfall", () => {
    const result = allocateDailyVl({
      totalSlots: 5,
      spare: { OPENER: 1, MID: 1, CLOSER: 1 },
      caps: { OPENER: 1, MID: 1, CLOSER: 1 },
      floors: zeroFloors,
    });
    expect(result.slots).toEqual({ OPENER: 1, MID: 1, CLOSER: 1 });
    expect(result.shortfall).toBe(2);
    expectConserved(5, result);
  });

  it("does not spill seats into a zero-spare bucket", () => {
    const result = allocateDailyVl({
      totalSlots: 5,
      spare: { OPENER: 10, MID: 0, CLOSER: 0 },
      caps: { OPENER: 2, MID: 10, CLOSER: 10 },
      floors: zeroFloors,
    });
    expect(result.slots).toEqual({ OPENER: 2, MID: 0, CLOSER: 0 });
    expect(result.shortfall).toBe(3);
  });

  it("keeps approved floors before proportioning the rest", () => {
    const result = allocateDailyVl({
      totalSlots: 5,
      spare: { OPENER: 1, MID: 1, CLOSER: 1 },
      caps: openCaps,
      floors: { OPENER: 3, MID: 0, CLOSER: 0 },
    });
    expect(result.slots).toEqual({ OPENER: 4, MID: 1, CLOSER: 0 });
    expectConserved(5, result);
  });

  it("allocates nothing and flags an understaffed day when spare is zero", () => {
    const result = allocateDailyVl({
      totalSlots: 5,
      spare: { OPENER: 0, MID: 0, CLOSER: 0 },
      caps: openCaps,
      floors: zeroFloors,
    });
    expect(result.slots).toEqual({ OPENER: 0, MID: 0, CLOSER: 0 });
    expect(result.shortfall).toBe(5);
    expect(result.understaffed).toBe(true);
    expect(result.warnings).toContain("Understaffed, VL not recommended");
  });

  it("does not reduce a bucket below approved leave when that already exceeds the cap", () => {
    const result = allocateDailyVl({
      totalSlots: 5,
      spare: { OPENER: 1, MID: 1, CLOSER: 1 },
      caps: openCaps,
      floors: { OPENER: 4, MID: 2, CLOSER: 0 },
    });
    expect(result.slots).toEqual({ OPENER: 4, MID: 2, CLOSER: 0 });
    expect(result.overAllocatedBy).toBe(1);
    expect(result.warnings.join(" ")).toContain("Approved leaves exceed totalSlots");
  });
});
