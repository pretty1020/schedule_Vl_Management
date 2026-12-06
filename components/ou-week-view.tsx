import type { OuWeekActive } from "@/lib/staffing/ou-summary";
import { StaffingWeekPanel } from "@/components/staffing-week-panel";

/** Week summary + modern staffing table (used by Weekly staffing). */
export function OuWeekView({ week, lobCode = "LOB" }: { week: OuWeekActive; lobCode?: string }) {
  return <StaffingWeekPanel week={week} lobCode={lobCode} />;
}
