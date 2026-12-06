import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/db/prisma";
import { log } from "@/lib/logging/logger";

export async function enqueueNotification(input: {
  userId: string;
  template: string;
  subject: string;
  body: string;
  entityType?: string;
  entityId?: string;
  idempotencyKey: string;
  channel?: "EMAIL" | "IN_APP";
}) {
  const existing = await prisma.notification.findUnique({
    where: { idempotencyKey: input.idempotencyKey },
  });
  if (existing) return existing;

  const channel = input.channel ?? "EMAIL";
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: input.userId },
    select: { email: true, personalEmail: true, siteId: true },
  });

  const template = await prisma.emailTemplate.findUnique({
    where: { siteId_key: { siteId: user.siteId, key: input.template } },
    select: { enabled: true, subject: true },
  });
  if (template && !template.enabled) {
    log("info", "notification_skipped_disabled_template", {
      template: input.template,
      userId: input.userId,
      siteId: user.siteId,
    });
    return null;
  }

  const subject = template?.subject?.trim() || input.subject;
  const to = user.personalEmail || user.email;
  const usedPersonalEmail = !!user.personalEmail;

  const notification = await prisma.notification.create({
    data: {
      id: randomUUID(),
      userId: input.userId,
      channel,
      template: input.template,
      payload: { subject, body: input.body },
      status: "QUEUED",
      idempotencyKey: input.idempotencyKey,
      entityType: input.entityType,
      entityId: input.entityId,
      usedPersonalEmail: channel === "EMAIL" ? usedPersonalEmail : null,
      toEmail: channel === "EMAIL" ? to : null,
    },
  });

  if (channel === "IN_APP" || process.env.EMAIL_DEV_MODE === "true" || !process.env.RESEND_API_KEY) {
    log("info", channel === "IN_APP" ? "in_app_notification" : "email_dev_mode", {
      template: input.template,
      userId: input.userId,
      notificationId: notification.id,
      entityId: input.entityId,
    });
    return prisma.notification.update({
      where: { id: notification.id },
      data: { status: "SENT", sentAt: new Date() },
    });
  }

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: process.env.EMAIL_FROM,
        to: [to],
        subject,
        text: input.body,
      }),
    });
    if (!response.ok) {
      return prisma.notification.update({
        where: { id: notification.id },
        data: { status: "FAILED", error: `Resend ${response.status}` },
      });
    }
    const payload = (await response.json()) as { id?: string };
    return prisma.notification.update({
      where: { id: notification.id },
      data: { status: "SENT", resendMessageId: payload.id, sentAt: new Date() },
    });
  } catch (error) {
    return prisma.notification.update({
      where: { id: notification.id },
      data: {
        status: "FAILED",
        error: error instanceof Error ? error.name : "send_failed",
      },
    });
  }
}
