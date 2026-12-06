import { describe, expect, it } from "vitest";
import {
  deriveRequestStatus,
  hasDateStarted,
  meetsNotice,
  normalizeDateKeys,
  remainingSlots,
  resolveDateOutcome,
  sortWaitlist,
} from "@/lib/leave/helpers";

const allocation = {
  openerSlots: 3,
  midSlots: 2,
  closerSlots: 1,
  openerUsed: 1,
  midUsed: 0,
  closerUsed: 0,
  openerReserved: 1,
  midReserved: 2,
  closerReserved: 0,
};

describe("remaining slots and outcomes", () => {
  it("computes slots - used - reserved per bucket", () => {
    expect(remainingSlots(allocation, "OPENER")).toBe(1);
    expect(remainingSlots(allocation, "MID")).toBe(0);
    expect(remainingSlots(allocation, "CLOSER")).toBe(1);
  });

  it("maps remaining slots to a date outcome", () => {
    expect(resolveDateOutcome({ remaining: 1, waitlistEnabled: true, autoApprove: false })).toBe("PENDING");
    expect(resolveDateOutcome({ remaining: 1, waitlistEnabled: true, autoApprove: true })).toBe("APPROVED");
    expect(resolveDateOutcome({ remaining: 0, waitlistEnabled: true, autoApprove: true })).toBe("WAITLISTED");
    expect(resolveDateOutcome({ remaining: 0, waitlistEnabled: false, autoApprove: false })).toBe("UNAVAILABLE");
  });

  it("derives request status from date statuses", () => {
    expect(deriveRequestStatus(["PENDING", "PENDING"])).toBe("PENDING");
    expect(deriveRequestStatus(["APPROVED", "APPROVED"])).toBe("APPROVED");
    expect(deriveRequestStatus(["APPROVED", "WAITLISTED"])).toBe("WAITLISTED");
  });
});

describe("date helpers", () => {
  it("normalizes, de-duplicates and sorts date keys", () => {
    expect(normalizeDateKeys(["2026-12-11", "2026-12-10", "2026-12-11"])).toEqual(["2026-12-10", "2026-12-11"]);
    expect(() => normalizeDateKeys(["2026-02-30"])).toThrow();
    expect(() => normalizeDateKeys([])).toThrow();
  });

  it("checks notice in whole site-local days", () => {
    expect(meetsNotice("2026-12-06", "2026-12-09", 3)).toBe(true);
    expect(meetsNotice("2026-12-06", "2026-12-08", 3)).toBe(false);
  });

  it("starts a date at site-local midnight", () => {
    // 2026-12-10 00:00 Manila is 2026-12-09T16:00Z
    expect(hasDateStarted("2026-12-10", "Asia/Manila", new Date("2026-12-09T15:59:00Z"))).toBe(false);
    expect(hasDateStarted("2026-12-10", "Asia/Manila", new Date("2026-12-09T16:00:00Z"))).toBe(true);
  });
});

describe("waitlist ordering", () => {
  const base = { createdAt: new Date("2026-12-01T00:00:00Z") };
  const rows = [
    { id: "a", queuedAt: new Date("2026-12-04T01:00:00Z"), hireDate: new Date("2024-05-01"), ...base },
    { id: "b", queuedAt: new Date("2026-12-04T02:00:00Z"), hireDate: new Date("2020-01-01"), ...base },
    { id: "c", queuedAt: new Date("2026-12-04T00:00:00Z"), hireDate: null, ...base },
  ];

  it("orders by queue time without seniority", () => {
    expect(sortWaitlist(rows, false).map((r) => r.id)).toEqual(["c", "a", "b"]);
  });

  it("orders by hire date with nulls last under seniority", () => {
    expect(sortWaitlist(rows, true).map((r) => r.id)).toEqual(["b", "a", "c"]);
  });
});
