"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth/guard";
import { prisma } from "@/lib/db/prisma";

export async function markNotificationReadAction(formData: FormData) {
  const actor = await requireUser();
  const id = z.string().min(1).parse(formData.get("notificationId"));
  await prisma.notification.updateMany({
    where: { id, userId: actor.id, readAt: null },
    data: { readAt: new Date() },
  });
  revalidatePath("/notifications");
}

export async function markAllNotificationsReadAction() {
  const actor = await requireUser();
  await prisma.notification.updateMany({
    where: { userId: actor.id, readAt: null },
    data: { readAt: new Date() },
  });
  revalidatePath("/notifications");
}
