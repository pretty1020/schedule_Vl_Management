import { describe, expect, it } from "vitest";
import { csvToRecords, parseCsv } from "@/lib/uploads/csv";

describe("parseCsv", () => {
  it("parses quoted commas", () => {
    const rows = parseCsv('a,b\n"1,2",3\n');
    expect(rows[0]).toEqual(["a", "b"]);
    expect(rows[1]).toEqual(["1,2", "3"]);
  });

  it("maps headers", () => {
    const { records } = csvToRecords(parseCsv("employee_id,date\nA001,2026-12-10\n"), [
      "employee_id",
      "date",
    ]);
    expect(records[0]?.values).toEqual({ employee_id: "A001", date: "2026-12-10" });
  });
});
