import { describe, expect, it } from "vitest";
import { parseCsv } from "@/lib/uploads/csv";
import { validateOverUnderRows, type OverUnderContext } from "@/lib/uploads/over-under";
import { validateScheduleRows, type ScheduleContext } from "@/lib/uploads/schedule";
import type { BucketRuleInput } from "@/lib/uploads/shared";

const rules: BucketRuleInput[] = [
  { lobId: null, bucket: "OPENER", shiftStartFromMinute: 0, shiftStartToMinute: 480, coverageStartMinute: 360, coverageEndMinute: 720 },
  { lobId: null, bucket: "MID", shiftStartFromMinute: 480, shiftStartToMinute: 720, coverageStartMinute: 720, coverageEndMinute: 1020 },
  { lobId: null, bucket: "CLOSER", shiftStartFromMinute: 720, shiftStartToMinute: 1440, coverageStartMinute: 1020, coverageEndMinute: 1440 },
];

describe("parseCsv", () => {
  it("handles quotes, escaped quotes, CRLF and a BOM", () => {
    expect(parseCsv('\uFEFFa,b\r\n"x,1","he said ""hi"""\r\n')).toEqual([
      ["a", "b"],
      ["x,1", 'he said "hi"'],
    ]);
  });

  it("keeps embedded newlines and trailing empty fields", () => {
    expect(parseCsv('a,b,c\n"line1\nline2",,')).toEqual([
      ["a", "b", "c"],
      ["line1\nline2", "", ""],
    ]);
  });

  it("throws on an unterminated quote", () => {
    expect(() => parseCsv('a,"b')).toThrow();
  });
});

describe("validateScheduleRows", () => {
  const context: ScheduleContext = {
    siteId: "site",
    timezone: "Asia/Manila",
    usersByEmployeeId: new Map([["A001", { id: "u1", lobId: "lob", teamId: "team", active: true }]]),
    bucketRules: rules,
  };
  const header = "employee_id,date,shift_start,shift_end,shift_type";

  it("classifies the bucket from the shift start in site time", () => {
    const result = validateScheduleRows(
      parseCsv(`${header}\nA001,2026-12-14,2026-12-14T06:00:00+08:00,2026-12-14T15:00:00+08:00,WORK`),
      context,
    );
    expect(result.ok).toBe(true);
    expect(result.rows[0].parsed?.bucket).toBe("OPENER");
    expect(result.rows[0].parsed?.shiftStart?.toISOString()).toBe("2026-12-13T22:00:00.000Z");
  });

  it("accepts empty times for RDO and rejects them for WORK, unknown ids and duplicates", () => {
    const result = validateScheduleRows(
      parseCsv(`${header}\nA001,2026-12-15,,,RDO\nA001,2026-12-15,,,RDO\nA001,2026-12-16,,,WORK\nZ999,2026-12-16,,,RDO`),
      context,
    );
    expect(result.rows.map((row) => row.errors.length > 0)).toEqual([false, true, true, true]);
    expect(result.rows[0].parsed?.bucket).toBe("NONE");
    expect(result.errorCount).toBe(3);
  });

  it("reports missing headers", () => {
    expect(validateScheduleRows(parseCsv("employee_id,date\nA001,2026-12-14"), context).headerErrors).toHaveLength(1);
  });
});

describe("validateOverUnderRows", () => {
  const context: OverUnderContext = {
    siteId: "site",
    lobsByCode: new Map([["CARE", { id: "lob" }]]),
    bucketRules: rules,
  };
  const header = "lob_code,date,interval_start_minute,interval_end_minute,required,scheduled";

  it("computes variance and derives the bucket from coverage", () => {
    const result = validateOverUnderRows(
      parseCsv(`${header}\ncare,2026-12-14,360,420,10,12.5\nCARE,2026-12-14,1080,1140,9,7`),
      context,
    );
    expect(result.ok).toBe(true);
    expect(result.rows[0].parsed).toMatchObject({ variance: 2.5, derivedBucket: "OPENER" });
    expect(result.rows[1].parsed).toMatchObject({ variance: -2, derivedBucket: "CLOSER" });
  });

  it("rejects bad intervals, unknown lobs and duplicate intervals", () => {
    const result = validateOverUnderRows(
      parseCsv(`${header}\nCARE,2026-12-14,420,360,1,1\nNOPE,2026-12-14,0,60,1,1\nCARE,2026-12-14,0,60,1,1\nCARE,2026-12-14,0,60,1,1`),
      context,
    );
    expect(result.rows.map((row) => row.errors.length > 0)).toEqual([true, true, false, true]);
  });
});
