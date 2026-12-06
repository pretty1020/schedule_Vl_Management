import { prisma } from "@/lib/db/prisma";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const payload = (await request.json()) as {
    id?: string;
    type?: string;
    data?: { email_id?: string };
  };
  const eventId = payload.id ?? crypto.randomUUID();
  await prisma.resendWebhookEvent.upsert({
    where: { eventId },
    create: {
      eventId,
      type: payload.type ?? "unknown",
      resendMessageId: payload.data?.email_id,
      processedAt: new Date(),
    },
    update: { processedAt: new Date() },
  });

  if (payload.data?.email_id && payload.type === "email.delivered") {
    await prisma.notification.updateMany({
      where: { resendMessageId: payload.data.email_id },
      data: { status: "DELIVERED", deliveredAt: new Date() },
    });
  }
  if (payload.data?.email_id && payload.type === "email.bounced") {
    await prisma.notification.updateMany({
      where: { resendMessageId: payload.data.email_id },
      data: { status: "BOUNCED" },
    });
  }
  if (payload.data?.email_id && payload.type === "email.complained") {
    await prisma.notification.updateMany({
      where: { resendMessageId: payload.data.email_id },
      data: { status: "COMPLAINED" },
    });
  }

  return Response.json({ ok: true });
}
