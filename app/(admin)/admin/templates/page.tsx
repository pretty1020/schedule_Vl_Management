import { toggleEmailTemplateAction } from "@/app/actions/admin";
import { requirePermission } from "@/lib/auth/guard";
import { prisma } from "@/lib/db/prisma";
import { Badge, DataTable, PageHeader, Panel, PrimaryButton, SecondaryButton } from "@/components/ui";

export default async function TemplatesPage() {
  const actor = await requirePermission("template:manage");
  const templates = await prisma.emailTemplate.findMany({
    where: { siteId: actor.siteId },
    orderBy: { key: "asc" },
  });

  return (
    <>
      <PageHeader
        eyebrow="Admin"
        title="Email templates"
        description="Turn notification templates on or off. Subjects are used by Resend in production and logged in EMAIL_DEV_MODE."
      />
      <Panel>
        <DataTable
          headers={["Key", "Subject", "Enabled", ""]}
          rows={templates.map((template) => [
            <span key={template.id} className="font-mono text-sm">
              {template.key}
            </span>,
            template.subject,
            <Badge key={`${template.id}-en`} tone={template.enabled ? "good" : "warn"}>
              {template.enabled ? "On" : "Off"}
            </Badge>,
            <form key={`${template.id}-toggle`} action={toggleEmailTemplateAction}>
              <input type="hidden" name="id" value={template.id} />
              <input type="hidden" name="enabled" value={template.enabled ? "0" : "1"} />
              {template.enabled ? (
                <SecondaryButton type="submit" pendingLabel="Updating…">
                  Disable
                </SecondaryButton>
              ) : (
                <PrimaryButton type="submit" pendingLabel="Updating…">
                  Enable
                </PrimaryButton>
              )}
            </form>,
          ])}
        />
      </Panel>
    </>
  );
}
