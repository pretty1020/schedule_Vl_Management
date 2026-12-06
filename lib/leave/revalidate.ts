import { revalidatePath } from "next/cache";

export function revalidateLeavePaths() {
  revalidatePath("/requests");
  revalidatePath("/availability");
  revalidatePath("/schedule");
  revalidatePath("/console/queue");
  revalidatePath("/console/planner");
  revalidatePath("/console/staffing");
  revalidatePath("/notifications");
  revalidatePath("/guide");
}
