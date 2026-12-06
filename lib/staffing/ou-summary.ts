import { prisma } from "@/lib/db/prisma";
import { calendarDateKey } from "@/lib/time/timezone";
import {
  applyShiftOverride,
  loadWorkShiftsForLobDate,
  projectOuIntervals,
  type ShiftLike,
} from "@/lib/staffing/recompute-ou";

export type OuIntervalRow = {
  date: string;
  startMinute: number;
  endMinute: number;
  label: string;
  required: number;
  scheduled: number;
  variance: number;
  bucket: string;
};

export type OuIntervalSummary = {
  date: string;
  intervals: number;
  totalRequired: number;
  totalScheduled: number;
  totalVariance: number;
  byBucket: Record<string, { required: number; scheduled: number; variance: number }>;
  batchId: string | null;
  label: "before" | "after" | "active";
};

export type OuWeekCompare = {
  weekStart: string;
  weekEnd: string;
  focusDate: string;
  beforeBatchId: string | null;
  afterBatchId: string | null;
  days: Array<{
    date: string;
    beforeTotalVariance: number;
    afterTotalVariance: number;
    beforeScheduled: number;
    afterScheduled: number;
    intervals: Array<{
      startMinute: number;
      endMinute: number;
      label: string;
      bucket: string;
      beforeRequired: number;
      beforeScheduled: number;
      beforeVariance: number;
      afterRequired: number;
      afterScheduled: number;
      afterVariance: number;
      deltaVariance: number;
    }>;
  }>;
};

function emptyBuckets() {
  return {
    OPENER: { required: 0, scheduled: 0, variance: 0 },
    MID: { required: 0, scheduled: 0, variance: 0 },
    CLOSER: { required: 0, scheduled: 0, variance: 0 },
  };
}

function minuteLabel(start: number, end: number) {
  const fmt = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
  return `${fmt(start)}–${fmt(end)}`;
}

function weekBounds(focus: Date): { start: Date; end: Date; keys: string[] } {
  // ISO week: Monday start (UTC calendar dates used by this app).
  const day = focus.getUTCDay(); // 0 Sun .. 6 Sat
  const offsetToMon = day === 0 ? -6 : 1 - day;
  const start = new Date(Date.UTC(focus.getUTCFullYear(), focus.getUTCMonth(), focus.getUTCDate() + offsetToMon));
  const keys: string[] = [];
  for (let i = 0; i < 7; i += 1) {
    const d = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate() + i));
    keys.push(calendarDateKey(d));
  }
  const end = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate() + 6));
  return { start, end, keys };
}

export async function resolveOuBatchId(input: {
  siteId: string;
  lobId: string;
  date: Date;
  preferBatchId?: string | null;
}): Promise<string | null> {
  if (input.preferBatchId) return input.preferBatchId;
  const activation = await prisma.staffingActivation.findFirst({
    where: { lobId: input.lobId, date: input.date, active: true },
    select: { batchId: true },
  });
  if (activation?.batchId) return activation.batchId;

  const latest = await prisma.overUnderEntry.findFirst({
    where: { siteId: input.siteId, lobId: input.lobId, date: input.date },
    orderBy: { createdAt: "desc" },
    select: { batchId: true },
  });
  return latest?.batchId ?? null;
}

export async function summarizeOuForDate(input: {
  siteId: string;
  lobId: string;
  date: Date;
  preferBatchId?: string | null;
  label?: OuIntervalSummary["label"];
}): Promise<OuIntervalSummary> {
  const dateKey = calendarDateKey(input.date);
  const batchId = await resolveOuBatchId(input);
  const rows = batchId
    ? await prisma.overUnderEntry.findMany({
        where: { batchId, lobId: input.lobId, date: input.date },
        orderBy: { intervalStartMinute: "asc" },
      })
    : [];

  const byBucket = emptyBuckets();
  let totalRequired = 0;
  let totalScheduled = 0;
  let totalVariance = 0;
  for (const row of rows) {
    const required = Number(row.required);
    const scheduled = Number(row.scheduled);
    const variance = Number(row.variance);
    totalRequired += required;
    totalScheduled += scheduled;
    totalVariance += variance;
    const bucket = row.derivedBucket in byBucket ? row.derivedBucket : "MID";
    if (bucket in byBucket) {
      byBucket[bucket as keyof typeof byBucket].required += required;
      byBucket[bucket as keyof typeof byBucket].scheduled += scheduled;
      byBucket[bucket as keyof typeof byBucket].variance += variance;
    }
  }

  return {
    date: dateKey,
    intervals: rows.length,
    totalRequired,
    totalScheduled,
    totalVariance,
    byBucket,
    batchId,
    label: input.label ?? "active",
  };
}

/** Oldest OU batch for the day (baseline / before). */
export async function findBaselineOuBatchId(input: {
  siteId: string;
  lobId: string;
  date: Date;
}): Promise<string | null> {
  const row = await prisma.overUnderEntry.findFirst({
    where: { siteId: input.siteId, lobId: input.lobId, date: input.date },
    orderBy: { createdAt: "asc" },
    select: { batchId: true },
  });
  return row?.batchId ?? null;
}

/** Newest OU batch that differs from baseline (after / demo projection). */
export async function findAlternateOuBatchId(input: {
  siteId: string;
  lobId: string;
  date: Date;
  excludeBatchId?: string | null;
}): Promise<string | null> {
  const row = await prisma.overUnderEntry.findFirst({
    where: {
      siteId: input.siteId,
      lobId: input.lobId,
      date: input.date,
      ...(input.excludeBatchId ? { batchId: { not: input.excludeBatchId } } : {}),
    },
    orderBy: { createdAt: "desc" },
    select: { batchId: true },
  });
  return row?.batchId ?? null;
}

async function loadIntervalMap(input: {
  batchId: string | null;
  lobId: string;
  dates: Date[];
}): Promise<Map<string, OuIntervalRow>> {
  const map = new Map<string, OuIntervalRow>();
  if (!input.batchId) return map;
  const rows = await prisma.overUnderEntry.findMany({
    where: {
      batchId: input.batchId,
      lobId: input.lobId,
      date: { in: input.dates },
    },
    orderBy: [{ date: "asc" }, { intervalStartMinute: "asc" }],
  });
  for (const row of rows) {
    const date = calendarDateKey(row.date);
    const key = `${date}|${row.intervalStartMinute}`;
    map.set(key, {
      date,
      startMinute: row.intervalStartMinute,
      endMinute: row.intervalEndMinute,
      label: minuteLabel(row.intervalStartMinute, row.intervalEndMinute),
      required: Number(row.required),
      scheduled: Number(row.scheduled),
      variance: Number(row.variance),
      bucket: row.derivedBucket,
    });
  }
  return map;
}

/** Full Mon–Sun week of 30-minute before/after OU rows for schedule-change review. */
export async function compareOuWeek(input: {
  siteId: string;
  lobId: string;
  focusDate: Date;
}): Promise<OuWeekCompare> {
  const { start, end, keys } = weekBounds(input.focusDate);
  const dates = keys.map((key) => {
    const [y, m, d] = key.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, d));
  });

  // Per-day batches so weeks with mixed upload/recompute history stay aligned.
  const focusBeforeBatchId = await findBaselineOuBatchId({
    siteId: input.siteId,
    lobId: input.lobId,
    date: input.focusDate,
  });
  const focusAfterBatchId =
    (await findAlternateOuBatchId({
      siteId: input.siteId,
      lobId: input.lobId,
      date: input.focusDate,
      excludeBatchId: focusBeforeBatchId,
    })) ?? focusBeforeBatchId;

  const days = [];
  for (const date of keys) {
    const [y, m, d] = date.split("-").map(Number);
    const dayDate = new Date(Date.UTC(y, m - 1, d));
    const beforeBatchId = await findBaselineOuBatchId({
      siteId: input.siteId,
      lobId: input.lobId,
      date: dayDate,
    });
    const afterBatchId =
      (await resolveOuBatchId({
        siteId: input.siteId,
        lobId: input.lobId,
        date: dayDate,
      })) ?? beforeBatchId;

    const beforeMap = await loadIntervalMap({
      batchId: beforeBatchId,
      lobId: input.lobId,
      dates: [dayDate],
    });
    const afterMap = await loadIntervalMap({
      batchId: afterBatchId,
      lobId: input.lobId,
      dates: [dayDate],
    });

    const intervals = [];
    for (let minute = 0; minute < 1440; minute += 30) {
      const key = `${date}|${minute}`;
      const before = beforeMap.get(key);
      const after = afterMap.get(key);
      const beforeRequired = before?.required ?? 0;
      const beforeScheduled = before?.scheduled ?? 0;
      const beforeVariance = before?.variance ?? beforeScheduled - beforeRequired;
      const afterRequired = after?.required ?? beforeRequired;
      const afterScheduled = after?.scheduled ?? beforeScheduled;
      const afterVariance = after?.variance ?? afterScheduled - afterRequired;
      if (!before && !after) continue;
      intervals.push({
        startMinute: minute,
        endMinute: minute + 30,
        label: minuteLabel(minute, minute + 30),
        bucket: after?.bucket ?? before?.bucket ?? "MID",
        beforeRequired,
        beforeScheduled,
        beforeVariance,
        afterRequired,
        afterScheduled,
        afterVariance,
        deltaVariance: afterVariance - beforeVariance,
      });
    }
    days.push({
      date,
      beforeTotalVariance: intervals.reduce((sum, row) => sum + row.beforeVariance, 0),
      afterTotalVariance: intervals.reduce((sum, row) => sum + row.afterVariance, 0),
      beforeScheduled: intervals.reduce((sum, row) => sum + row.beforeScheduled, 0),
      afterScheduled: intervals.reduce((sum, row) => sum + row.afterScheduled, 0),
      intervals,
    });
  }

  return {
    weekStart: calendarDateKey(start),
    weekEnd: calendarDateKey(end),
    focusDate: calendarDateKey(input.focusDate),
    beforeBatchId: focusBeforeBatchId,
    afterBatchId: focusAfterBatchId,
    days,
  };
}

export type OuWeekActive = {
  weekStart: string;
  weekEnd: string;
  lobId: string;
  days: Array<{
    date: string;
    totalRequired: number;
    totalScheduled: number;
    totalVariance: number;
    intervals: OuIntervalRow[];
    batchId: string | null;
  }>;
};

/** Active (current) OU for a Mon–Sun week — used by the staffing page. */
export async function summarizeActiveOuWeek(input: {
  siteId: string;
  lobId: string;
  weekStart: Date;
}): Promise<OuWeekActive> {
  const { start, end, keys } = weekBounds(input.weekStart);
  const days = [];
  for (const key of keys) {
    const [y, m, d] = key.split("-").map(Number);
    const date = new Date(Date.UTC(y, m - 1, d));
    const batchId = await resolveOuBatchId({
      siteId: input.siteId,
      lobId: input.lobId,
      date,
    });
    const rows = batchId
      ? await prisma.overUnderEntry.findMany({
          where: { batchId, lobId: input.lobId, date },
          orderBy: { intervalStartMinute: "asc" },
        })
      : [];
    const intervals: OuIntervalRow[] = rows.map((row) => ({
      date: key,
      startMinute: row.intervalStartMinute,
      endMinute: row.intervalEndMinute,
      label: minuteLabel(row.intervalStartMinute, row.intervalEndMinute),
      required: Number(row.required),
      scheduled: Number(row.scheduled),
      variance: Number(row.variance),
      bucket: row.derivedBucket,
    }));
    days.push({
      date: key,
      totalRequired: intervals.reduce((sum, row) => sum + row.required, 0),
      totalScheduled: intervals.reduce((sum, row) => sum + row.scheduled, 0),
      totalVariance: intervals.reduce((sum, row) => sum + row.variance, 0),
      intervals,
      batchId,
    });
  }
  return {
    weekStart: calendarDateKey(start),
    weekEnd: calendarDateKey(end),
    lobId: input.lobId,
    days,
  };
}

/** Before = live shifts today; After = live shifts with the proposed assignment change. */
export async function previewScheduleChangeOuWeek(input: {
  siteId: string;
  lobId: string;
  focusDate: Date;
  assignmentId: string;
  proposed: Partial<ShiftLike> | null;
}): Promise<OuWeekCompare> {
  const { start, end, keys } = weekBounds(input.focusDate);
  const dates = keys.map((key) => {
    const [y, m, d] = key.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, d));
  });

  const days = [];
  for (let i = 0; i < dates.length; i += 1) {
    const date = dates[i]!;
    const dateKey = keys[i]!;
    const shifts = await loadWorkShiftsForLobDate(prisma, {
      siteId: input.siteId,
      lobId: input.lobId,
      date,
    });
    const beforeIntervals = await projectOuIntervals({
      siteId: input.siteId,
      lobId: input.lobId,
      date,
      shifts,
    });
    const afterShifts =
      calendarDateKey(date) === calendarDateKey(input.focusDate)
        ? applyShiftOverride(shifts, input.assignmentId, input.proposed)
        : shifts;
    const afterIntervals = await projectOuIntervals({
      siteId: input.siteId,
      lobId: input.lobId,
      date,
      shifts: afterShifts,
    });

    const byMinute = new Map<number, { before: (typeof beforeIntervals)[0] | undefined; after: (typeof afterIntervals)[0] | undefined }>();
    for (const row of beforeIntervals) {
      byMinute.set(row.intervalStartMinute, { before: row, after: undefined });
    }
    for (const row of afterIntervals) {
      const existing = byMinute.get(row.intervalStartMinute) ?? { before: undefined, after: undefined };
      existing.after = row;
      byMinute.set(row.intervalStartMinute, existing);
    }

    const intervals = [...byMinute.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([minute, pair]) => {
        const beforeRequired = pair.before?.required ?? pair.after?.required ?? 0;
        const beforeScheduled = pair.before?.scheduled ?? 0;
        const beforeVariance = pair.before?.variance ?? beforeScheduled - beforeRequired;
        const afterRequired = pair.after?.required ?? beforeRequired;
        const afterScheduled = pair.after?.scheduled ?? beforeScheduled;
        const afterVariance = pair.after?.variance ?? afterScheduled - afterRequired;
        return {
          startMinute: minute,
          endMinute: minute + 30,
          label: minuteLabel(minute, minute + 30),
          bucket: pair.after?.derivedBucket ?? pair.before?.derivedBucket ?? "MID",
          beforeRequired,
          beforeScheduled,
          beforeVariance,
          afterRequired,
          afterScheduled,
          afterVariance,
          deltaVariance: afterVariance - beforeVariance,
        };
      })
      .filter((row) => row.beforeScheduled > 0 || row.afterScheduled > 0 || row.beforeRequired > 0 || row.afterRequired > 0);

    days.push({
      date: dateKey,
      beforeTotalVariance: intervals.reduce((sum, row) => sum + row.beforeVariance, 0),
      afterTotalVariance: intervals.reduce((sum, row) => sum + row.afterVariance, 0),
      beforeScheduled: intervals.reduce((sum, row) => sum + row.beforeScheduled, 0),
      afterScheduled: intervals.reduce((sum, row) => sum + row.afterScheduled, 0),
      intervals,
    });
  }

  return {
    weekStart: calendarDateKey(start),
    weekEnd: calendarDateKey(end),
    focusDate: calendarDateKey(input.focusDate),
    beforeBatchId: "live-before",
    afterBatchId: "live-after",
    days,
  };
}
