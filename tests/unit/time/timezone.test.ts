import { describe, expect, it } from "vitest";
import { formatInSiteZone, zonedDateTimeToUtc } from "@/lib/time/timezone";

describe("site timezone", () => {
  it("stores Manila wall time as UTC", () => {
    const start = zonedDateTimeToUtc("2026-12-10", "15:00");
    const end = zonedDateTimeToUtc("2026-12-11", "00:00");
    expect(start.toISOString()).toBe("2026-12-10T07:00:00.000Z");
    expect(end.toISOString()).toBe("2026-12-10T16:00:00.000Z");
    expect(formatInSiteZone(start, "Asia/Manila", "yyyy-MM-dd HH:mm")).toBe("2026-12-10 15:00");
  });
});
