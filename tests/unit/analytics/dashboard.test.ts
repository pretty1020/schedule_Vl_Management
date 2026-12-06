import { describe, expect, it } from "vitest";

/** Pure helpers mirrored from dashboard week math for regression safety. */
function mondayOf(dateKey: string): Date {
  const [y, m, d] = dateKey.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  const day = date.getUTCDay();
  const offset = day === 0 ? -6 : 1 - day;
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + offset));
}

function calendarDateKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

describe("dashboard week math", () => {
  it("snaps weekdays to the Monday of that Mon–Sun week", () => {
    expect(calendarDateKey(mondayOf("2026-11-30"))).toBe("2026-11-30");
    expect(calendarDateKey(mondayOf("2026-12-02"))).toBe("2026-11-30");
    expect(calendarDateKey(mondayOf("2026-12-06"))).toBe("2026-11-30");
  });

  it("ends the week on Sunday", () => {
    const monday = mondayOf("2026-12-06");
    const sunday = new Date(
      Date.UTC(monday.getUTCFullYear(), monday.getUTCMonth(), monday.getUTCDate() + 6),
    );
    expect(calendarDateKey(sunday)).toBe("2026-12-06");
  });
});
