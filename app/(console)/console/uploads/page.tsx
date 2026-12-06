import { redirect } from "next/navigation";
import { rollbackBatchAction, uploadOverUnderAction, uploadScheduleAction } from "@/app/actions/uploads";
import { UploadConfirmForm } from "@/components/upload-confirm-form";
import { requireUser } from "@/lib/auth/guard";
import { hasPermission, homePath } from "@/lib/auth/permissions";
import { prisma } from "@/lib/db/prisma";
import { DEFAULT_TIMEZONE, formatInSiteZone } from "@/lib/time/timezone";
import { readErrorReport } from "@/lib/uploads/batch";
import { OVER_UNDER_HEADERS } from "@/lib/uploads/over-under";
import { SCHEDULE_HEADERS } from "@/lib/uploads/schedule";
import type { UploadStatus } from "@/generated/prisma/client";
import {
  Badge,
  DataTable,
  EmptyState,
  Field,
  Flash,
  PageHeader,
  Panel,
  SecondaryButton,
} from "@/components/ui";

const STATUS_TONE: Record<UploadStatus, "neutral" | "good" | "warn" | "bad" | "accent"> = {
  PENDING: "neutral",
  VALIDATED: "accent",
  COMMITTED: "good",
  REJECTED: "bad",
  ROLLED_BACK: "warn",
  FAILED: "bad",
};

const KIND_LABEL = {
  SCHEDULE: "Schedule",
  OVER_UNDER: "Over/under",
  USER_IMPORT: "User import",
} as const;

function FileInput() {
  return (
    <input
      type="file"
      name="file"
      accept=".csv,text/csv"
      required
      className="block w-full text-sm file:mr-3 file:rounded-xl file:border file:border-line file:bg-background file:px-3 file:py-2 file:text-sm file:font-medium"
    />
  );
}

export default async function UploadsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; message?: string }>;
}) {
  const user = await requireUser();
  const canSchedule = hasPermission(user.role, "schedule:upload");
  const canStaffing = hasPermission(user.role, "staffing:upload");
  if (!canSchedule && !canStaffing) redirect(homePath(user.role));

  const { status, message } = await searchParams;
  const [site, batches] = await Promise.all([
    prisma.site.findUnique({ where: { id: user.siteId }, select: { timezone: true } }),
    prisma.uploadBatch.findMany({
      where: { siteId: user.siteId, kind: { in: ["SCHEDULE", "OVER_UNDER"] } },
      orderBy: { createdAt: "desc" },
      take: 30,
      include: { uploadedBy: { select: { name: true } }, lob: { select: { code: true } } },
    }),
  ]);
  const timezone = site?.timezone ?? DEFAULT_TIMEZONE;

  return (
    <>
      <PageHeader
        title="Uploads"
        description={`CSV schedules and over/under. Times use ${timezone}. Invalid files are rejected as a whole.`}
      />
      {message ? <Flash message={`${status === "error" ? "Error: " : ""}${message}`} /> : null}

      <div className="grid gap-6 lg:grid-cols-2">
        {canSchedule ? (
          <Panel>
            <h2 className="text-lg font-semibold text-navy">Schedule upload</h2>
            <p className="mt-1 text-sm text-muted">
              Columns: <code className="text-xs">{SCHEDULE_HEADERS.join(",")}</code>
            </p>
            <UploadConfirmForm
              action={uploadScheduleAction}
              confirmLabel="Replace existing schedules for every employee and date in this file. Weekly over/under will refresh for those days across the organization."
              submitLabel="Validate and commit"
            >
              <Field label="CSV file">
                <FileInput />
              </Field>
              <a className="inline-block text-sm text-sky underline" href="/api/templates/schedule" download>
                Download sample CSV
              </a>
            </UploadConfirmForm>
          </Panel>
        ) : null}

        {canStaffing ? (
          <Panel>
            <h2 className="text-lg font-semibold text-navy">Over/under upload</h2>
            <p className="mt-1 text-sm text-muted">
              Columns: <code className="text-xs">{OVER_UNDER_HEADERS.join(",")}</code>
            </p>
            <UploadConfirmForm
              action={uploadOverUnderAction}
              confirmLabel="Replace the active over/under staffing for every LOB and date in this file. Team and org weekly staffing views will use the new numbers."
              submitLabel="Validate and commit"
            >
              <Field label="CSV file">
                <FileInput />
              </Field>
              <a className="inline-block text-sm text-sky underline" href="/api/templates/over-under" download>
                Download sample CSV
              </a>
            </UploadConfirmForm>
          </Panel>
        ) : null}
      </div>

      <Panel className="mt-6">
        <h2 className="mb-4 text-lg font-semibold text-navy">Batch history</h2>
        {batches.length === 0 ? (
          <EmptyState title="No uploads yet" body="Committed batches show up here." />
        ) : (
          <DataTable
            headers={["Type", "File", "Status", "Rows", "Errors", "By", "When", ""]}
            rows={batches.map((batch) => {
              const report = readErrorReport(batch.errorReport);
              const canRollback =
                batch.status === "COMMITTED" &&
                hasPermission(user.role, batch.kind === "SCHEDULE" ? "schedule:upload" : "staffing:upload");
              return [
                KIND_LABEL[batch.kind],
                <span key="file" className="break-all">
                  {batch.fileName}
                  {batch.lob ? <span className="ml-2 text-xs text-muted">{batch.lob.code}</span> : null}
                </span>,
                <Badge key="status" tone={STATUS_TONE[batch.status]}>
                  {batch.status}
                </Badge>,
                batch.rowCount,
                report && (report.headerErrors.length > 0 || report.rows.length > 0) ? (
                  <details key="errors">
                    <summary className="cursor-pointer">{batch.errorCount}</summary>
                    <ul className="mt-2 max-w-sm list-disc space-y-1 pl-4 text-xs text-muted">
                      {report.headerErrors.map((error, index) => (
                        <li key={`h${index}`}>{error}</li>
                      ))}
                      {report.rows.slice(0, 20).map((row) => (
                        <li key={row.rowNumber}>
                          Row {row.rowNumber}: {row.messages.join(" ")}
                        </li>
                      ))}
                      {report.rows.length > 20 || report.truncated ? <li>More errors not shown.</li> : null}
                    </ul>
                  </details>
                ) : (
                  batch.errorCount
                ),
                batch.uploadedBy.name,
                formatInSiteZone(batch.createdAt, timezone),
                canRollback ? (
                  <form key="rollback" action={rollbackBatchAction}>
                    <input type="hidden" name="batchId" value={batch.id} />
                    <SecondaryButton type="submit" pendingLabel="Rolling back…">
                      Rollback
                    </SecondaryButton>
                  </form>
                ) : null,
              ];
            })}
          />
        )}
      </Panel>
    </>
  );
}
