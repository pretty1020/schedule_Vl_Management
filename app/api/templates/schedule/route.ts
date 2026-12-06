import { SCHEDULE_HEADERS } from "@/lib/uploads/schedule";

export const dynamic = "force-static";

const SAMPLE_ROWS = [
  ["A001", "2026-12-14", "2026-12-14T06:00:00+08:00", "2026-12-14T15:00:00+08:00", "WORK"],
  ["A002", "2026-12-14", "2026-12-14T10:00:00+08:00", "2026-12-14T19:00:00+08:00", "WORK"],
  ["A003", "2026-12-14", "2026-12-14T14:00:00+08:00", "2026-12-14T23:00:00+08:00", "WORK"],
  ["A004", "2026-12-14", "", "", "RDO"],
  ["A005", "2026-12-25", "", "", "HOLIDAY"],
];

export function GET() {
  const body = [SCHEDULE_HEADERS.join(","), ...SAMPLE_ROWS.map((row) => row.join(","))].join("\r\n") + "\r\n";
  return new Response(body, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="schedule-template.csv"',
      "Cache-Control": "public, max-age=3600",
    },
  });
}
