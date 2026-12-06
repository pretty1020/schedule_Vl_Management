import { OVER_UNDER_HEADERS } from "@/lib/uploads/over-under";

export const dynamic = "force-static";

const SAMPLE_ROWS = [
  ["CARE", "2026-12-14", "360", "420", "10", "12"],
  ["CARE", "2026-12-14", "420", "480", "12", "11"],
  ["CARE", "2026-12-14", "720", "780", "15", "15"],
  ["CARE", "2026-12-14", "1080", "1140", "9", "13"],
];

export function GET() {
  const body = [OVER_UNDER_HEADERS.join(","), ...SAMPLE_ROWS.map((row) => row.join(","))].join("\r\n") + "\r\n";
  return new Response(body, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="over-under-template.csv"',
      "Cache-Control": "public, max-age=3600",
    },
  });
}
