import "dotenv/config";
import { randomUUID } from "node:crypto";
import { hashPassword } from "@/lib/auth/password";
import {
  allocateDailyVl,
  emptyBuckets,
  type AllocationExplanation,
  type Bucket,
  type BucketCounts,
} from "@/lib/allocation";
import { createPrismaClient } from "@/lib/db/prisma";
import { Prisma } from "@/generated/prisma/client";
import { zonedDateTimeToUtc } from "@/lib/time/timezone";

const TIME_ZONE = "Asia/Manila";
const COMPUTED_AT = "2026-12-04T16:00:00.000Z";
const DATES = Array.from({ length: 30 }, (_, index) => `2026-12-${String(index + 1).padStart(2, "0")}`);
const HOLIDAYS = new Set(["2026-12-08", "2026-12-25", "2026-12-30"]);
const RULES = [
  { bucket: "OPENER" as const, from: 0, to: 480 },
  { bucket: "MID" as const, from: 480, to: 900 },
  { bucket: "CLOSER" as const, from: 900, to: 1440 },
];

type Agent = {
  id: string;
  employeeId: string;
  name: string;
  email: string;
  personalEmail: string;
  teamIndex: number;
  bucket: Bucket;
  isTeamLead: boolean;
  hireDate: Date;
};

function dateValue(dateKey: string): Date {
  const [year, month, day] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

function isRdo(dateKey: string, teamIndex: number): boolean {
  const weekday = dateValue(dateKey).getUTCDay();
  return weekday === (6 + teamIndex) % 7 || weekday === teamIndex % 7;
}

function bucketForMinute(minute: number): Bucket {
  if (minute < 480) return "OPENER";
  if (minute < 900) return "MID";
  return "CLOSER";
}

function varianceFor(dateKey: string, minute: number): number {
  if (dateKey === "2026-12-18") return -1;
  if (dateKey === "2026-12-10" || dateKey === "2026-12-11") {
    const spare = dateKey === "2026-12-10" ? [6, 2, 2] : [4, 2, 2];
    if (minute === 0) return spare[0];
    if (minute === 480) return spare[1];
    if (minute === 900) return spare[2];
    return 0;
  }
  const day = Number(dateKey.slice(-2));
  const wave = (day + Math.floor(minute / 30)) % 7;
  const bucket = bucketForMinute(minute);
  if (bucket === "OPENER") return wave < 3 ? 1 : -1;
  if (bucket === "MID") return wave % 2 === 0 ? 1 : 0;
  return wave > 4 ? 1 : -1;
}

function totalSlotsFor(dateKey: string): number {
  if (dateKey === "2026-12-10" || dateKey === "2026-12-15") return 10;
  if (dateKey === "2026-12-11") return 8;
  if (dateKey === "2026-12-18") return 5;
  return Number(dateKey.slice(-2)) % 7 === 0 ? 4 : 8;
}

function shiftInstants(dateKey: string, bucket: Bucket) {
  if (bucket === "OPENER") {
    return {
      shiftStart: zonedDateTimeToUtc(dateKey, "06:00", TIME_ZONE),
      shiftEnd: zonedDateTimeToUtc(dateKey, "15:00", TIME_ZONE),
    };
  }
  if (bucket === "MID") {
    return {
      shiftStart: zonedDateTimeToUtc(dateKey, "10:00", TIME_ZONE),
      shiftEnd: zonedDateTimeToUtc(dateKey, "19:00", TIME_ZONE),
    };
  }
  const [year, month, day] = dateKey.split("-").map(Number);
  const next = new Date(Date.UTC(year, month - 1, day + 1)).toISOString().slice(0, 10);
  return {
    shiftStart: zonedDateTimeToUtc(dateKey, "15:00", TIME_ZONE),
    shiftEnd: zonedDateTimeToUtc(next, "00:00", TIME_ZONE),
  };
}

async function chunks<T>(rows: T[], size: number, write: (part: T[]) => Promise<unknown>) {
  for (let index = 0; index < rows.length; index += size) {
    await write(rows.slice(index, index + size));
  }
}

async function main() {
  const password = process.env.SEED_USER_PASSWORD ?? "";
  if (password.length < 12) {
    throw new Error("Set SEED_USER_PASSWORD to at least 12 characters before seeding.");
  }
  const adminPassword = process.env.ADMIN_PASSWORD ?? password;
  if (adminPassword.length < 8) {
    throw new Error("Set ADMIN_PASSWORD (or SEED_USER_PASSWORD) to at least 8 characters.");
  }

  const prisma = createPrismaClient(process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL);
  const passwordHash = await hashPassword(password);
  const adminPasswordHash = await hashPassword(adminPassword);
  const now = new Date();

  const siteId = randomUUID();
  const careId = randomUUID();
  const salesId = randomUUID();
  const teamIds = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];
  const vlId = randomUUID();
  const scheduleBatchId = randomUUID();
  const staffingBatchId = randomUUID();
  const adminId = randomUUID();
  const careSchedulerId = randomUUID();
  const salesSchedulerId = randomUUID();
  const careLeadId = randomUUID();
  const salesLeadId = randomUUID();
  const directorId = randomUUID();

  const agents: Agent[] = Array.from({ length: 60 }, (_, index) => {
    const number = String(index + 1).padStart(3, "0");
    const year = 2016 + (index % 10);
    return {
      id: randomUUID(),
      employeeId: `A${number}`,
      name: `Agent ${number}`,
      email: `a${number}@wfm.local`,
      personalEmail: `a${number}.personal@example.com`,
      teamIndex: Math.floor(index / 15),
      bucket: (["OPENER", "MID", "CLOSER"] as const)[index % 3],
      isTeamLead: index % 15 === 0,
      hireDate: new Date(Date.UTC(year, index % 12, 1 + (index % 27))),
    };
  });

  const lobForTeam = (teamIndex: number) => (teamIndex < 2 ? careId : salesId);
  const schedulerForLob = (lobId: string) => (lobId === careId ? careSchedulerId : salesSchedulerId);

  type ShiftRow = {
    id: string;
    userId: string;
    siteId: string;
    lobId: string;
    teamId: string;
    date: Date;
    dateKey: string;
    shiftStart: Date | null;
    shiftEnd: Date | null;
    shiftType: "WORK" | "RDO" | "HOLIDAY" | "LEAVE";
    bucket: "OPENER" | "MID" | "CLOSER" | "NONE";
    source: "UPLOAD";
    uploadBatchId: string;
  };

  const shifts: ShiftRow[] = [];
  const caps = new Map<string, BucketCounts>();
  for (const agent of agents) {
    const lobId = lobForTeam(agent.teamIndex);
    for (const dateKey of DATES) {
      const holiday = HOLIDAYS.has(dateKey);
      const rdo = isRdo(dateKey, agent.teamIndex);
      const working = !holiday && !rdo;
      const times = working ? shiftInstants(dateKey, agent.bucket) : { shiftStart: null, shiftEnd: null };
      shifts.push({
        id: randomUUID(),
        userId: agent.id,
        siteId,
        lobId,
        teamId: teamIds[agent.teamIndex],
        date: dateValue(dateKey),
        dateKey,
        shiftStart: times.shiftStart,
        shiftEnd: times.shiftEnd,
        shiftType: holiday ? "HOLIDAY" : rdo ? "RDO" : "WORK",
        bucket: working ? agent.bucket : "NONE",
        source: "UPLOAD",
        uploadBatchId: scheduleBatchId,
      });
      if (!working) continue;
      const key = `${lobId}|${dateKey}`;
      const count = caps.get(key) ?? emptyBuckets();
      count[agent.bucket] += 1;
      caps.set(key, count);
    }
  }

  type IntervalRow = {
    id: string;
    batchId: string;
    siteId: string;
    lobId: string;
    date: Date;
    intervalStartMinute: number;
    intervalEndMinute: number;
    required: number;
    scheduled: number;
    variance: number;
    derivedBucket: Bucket;
  };
  const intervals: IntervalRow[] = [];
  const spare = new Map<string, BucketCounts>();
  for (const lobId of [careId, salesId]) {
    for (const dateKey of DATES) {
      const count = emptyBuckets();
      for (let minute = 0; minute < 1440; minute += 30) {
        const variance = varianceFor(dateKey, minute);
        const bucket = bucketForMinute(minute);
        if (variance > 0) count[bucket] += variance;
        intervals.push({
          id: randomUUID(),
          batchId: staffingBatchId,
          siteId,
          lobId,
          date: dateValue(dateKey),
          intervalStartMinute: minute,
          intervalEndMinute: minute + 30,
          required: 8,
          scheduled: 8 + variance,
          variance,
          derivedBucket: bucket,
        });
      }
      spare.set(`${lobId}|${dateKey}`, count);
    }
  }

  type AllocationRow = {
    id: string;
    siteId: string;
    lobId: string;
    leaveTypeId: string;
    date: Date;
    dateKey: string;
    totalSlots: number;
    openerSlots: number;
    midSlots: number;
    closerSlots: number;
    openerUsed: number;
    midUsed: number;
    closerUsed: number;
    openerReserved: number;
    midReserved: number;
    closerReserved: number;
    shortfall: number;
    overAllocatedBy: number;
    understaffed: boolean;
    mode: "AUTO" | "OVERRIDDEN";
    strategy: string;
    explanation: AllocationExplanation;
    sourceBatchId: string;
    overriddenById: string | null;
    overrideReason: string | null;
    overriddenAt: Date | null;
    lockedAt: Date | null;
    lockedById: string | null;
    publishedAt: Date;
    lastComputedAt: Date;
    version: number;
  };

  const allocations: AllocationRow[] = [];
  const audits: Prisma.AuditLogCreateManyInput[] = [];
  for (const lobId of [careId, salesId]) {
    for (const dateKey of DATES) {
      const key = `${lobId}|${dateKey}`;
      const auto = allocateDailyVl({
        totalSlots: totalSlotsFor(dateKey),
        spare: spare.get(key) ?? emptyBuckets(),
        caps: caps.get(key) ?? emptyBuckets(),
        floors: emptyBuckets(),
        rules: RULES.map((rule) => ({
          bucket: rule.bucket,
          shiftStartFromMinute: rule.from,
          shiftStartToMinute: rule.to,
          coverageStartMinute: rule.from,
          coverageEndMinute: rule.to,
        })),
        computedAt: COMPUTED_AT,
      });
      let result = auto;
      let mode: AllocationRow["mode"] = "AUTO";
      let overriddenById: string | null = null;
      let overrideReason: string | null = null;
      let overriddenAt: Date | null = null;
      let lockedAt: Date | null = null;
      let lockedById: string | null = null;
      if (dateKey === "2026-12-15") {
        const before = { ...result.slots };
        result = {
          ...result,
          slots: { OPENER: 5, MID: 3, CLOSER: 2 },
          shortfall: 0,
          overAllocatedBy: 0,
          warnings: [...result.warnings, "Scheduler override applied after the auto compute."],
        };
        result.explanation = {
          ...result.explanation,
          result: {
            slots: result.slots,
            shortfall: 0,
            overAllocatedBy: 0,
            understaffed: result.understaffed,
          },
          warnings: result.warnings,
        };
        mode = "OVERRIDDEN";
        overriddenById = schedulerForLob(lobId);
        overrideReason = "Held a fixed split for the mid-month campaign.";
        overriddenAt = now;
        audits.push({
          id: randomUUID(),
          actorId: overriddenById,
          actorRole: "SCHEDULER",
          action: "ALLOCATION_OVERRIDDEN",
          entityType: "DailyVLAllocation",
          entityId: "",
          siteId,
          lobId,
          reason: overrideReason,
          before,
          after: result.slots,
          createdAt: now,
        });
      }
      if (dateKey === "2026-12-20") {
        lockedAt = now;
        lockedById = schedulerForLob(lobId);
      }
      const id = randomUUID();
      const audit = audits.find((row) => row.lobId === lobId && row.before && dateKey === "2026-12-15" && row.entityId === "");
      if (audit) audit.entityId = id;
      allocations.push({
        id,
        siteId,
        lobId,
        leaveTypeId: vlId,
        date: dateValue(dateKey),
        dateKey,
        totalSlots: totalSlotsFor(dateKey),
        openerSlots: result.slots.OPENER,
        midSlots: result.slots.MID,
        closerSlots: result.slots.CLOSER,
        openerUsed: 0,
        midUsed: 0,
        closerUsed: 0,
        openerReserved: 0,
        midReserved: 0,
        closerReserved: 0,
        shortfall: result.shortfall,
        overAllocatedBy: result.overAllocatedBy,
        understaffed: result.understaffed,
        mode,
        strategy: "LARGEST_REMAINDER_V1",
        explanation: result.explanation,
        sourceBatchId: staffingBatchId,
        overriddenById,
        overrideReason,
        overriddenAt,
        lockedAt,
        lockedById,
        publishedAt: now,
        lastComputedAt: new Date(COMPUTED_AT),
        version: 1,
      });
    }
  }

  const balanceAdjustments = new Map<string, { used: number; pending: number }>();
  const requests: Prisma.LeaveRequestCreateManyInput[] = [];
  const requestDates: Prisma.LeaveRequestDateCreateManyInput[] = [];
  const revisions: Prisma.ShiftAssignmentRevisionCreateManyInput[] = [];
  const samples = [
    { employeeId: "A001", dateKey: "2026-12-10", status: "AWAITING_SCHEDULER", reason: "Family travel" },
    { employeeId: "A002", dateKey: "2026-12-10", status: "APPROVED", reason: "Hometown fiesta", decisionNote: "Coverage confirmed." },
    { employeeId: "A003", dateKey: "2026-12-18", status: "WAITLISTED", reason: "School event" },
    { employeeId: "A004", dateKey: "2026-12-09", status: "REJECTED", reason: "Personal errand", decisionNote: "Opener coverage is already tight." },
    { employeeId: "A005", dateKey: "2026-12-11", status: "CANCELLED", reason: "Plans changed" },
    { employeeId: "A006", dateKey: "2026-12-02", status: "EXPIRED", reason: "Submitted too late for that date" },
    { employeeId: "A031", dateKey: "2026-12-11", status: "APPROVED", reason: "Out of town", decisionNote: "Approved within the opener cap." },
  ] as const;

  for (const sample of samples) {
    const agent = agents.find((item) => item.employeeId === sample.employeeId);
    if (!agent) throw new Error(`Missing sample agent ${sample.employeeId}`);
    const shift = shifts.find((item) => item.userId === agent.id && item.dateKey === sample.dateKey);
    if (!shift || shift.shiftType !== "WORK" || shift.bucket === "NONE") {
      throw new Error(`${sample.employeeId} is not scheduled to work on ${sample.dateKey}`);
    }
    const allocation = allocations.find((item) => item.lobId === shift.lobId && item.dateKey === sample.dateKey);
    if (!allocation) throw new Error(`Missing allocation for ${sample.dateKey}`);
    const requestId = randomUUID();
    const bucket = shift.bucket;
    const counter =
      bucket === "OPENER" ? "opener" : bucket === "MID" ? "mid" : "closer";
    const awaitingDecision = sample.status === "AWAITING_SCHEDULER";
    if (awaitingDecision) allocation[`${counter}Reserved`] += 1;
    if (sample.status === "APPROVED") {
      allocation[`${counter}Used`] += 1;
      shift.shiftType = "LEAVE";
      revisions.push({
        id: randomUUID(),
        assignmentId: shift.id,
        actorId: schedulerForLob(shift.lobId),
        action: "LEAVE_APPROVED",
        before: { shiftType: "WORK", bucket },
        after: { shiftType: "LEAVE", bucket },
        createdAt: now,
      });
    }
    const current = balanceAdjustments.get(agent.id) ?? { used: 0, pending: 0 };
    if (awaitingDecision) current.pending += 1;
    if (sample.status === "APPROVED") current.used += 1;
    balanceAdjustments.set(agent.id, current);

    const decided = sample.status === "APPROVED" || sample.status === "REJECTED";
    const dateStatus =
      awaitingDecision
        ? "PENDING"
        : sample.status === "WAITLISTED"
          ? "WAITLISTED"
          : sample.status === "APPROVED"
            ? "APPROVED"
            : sample.status === "REJECTED"
              ? "REJECTED"
              : sample.status === "CANCELLED"
                ? "CANCELLED"
                : "EXPIRED";
    requests.push({
      id: requestId,
      userId: agent.id,
      siteId,
      lobId: shift.lobId,
      teamId: shift.teamId,
      leaveTypeId: vlId,
      status: sample.status,
      reason: sample.reason,
      decisionById: decided ? schedulerForLob(shift.lobId) : null,
      decisionNote: "decisionNote" in sample ? sample.decisionNote : null,
      decisionAt: decided ? now : null,
      autoApproved: false,
      idempotencyKey: `seed:${sample.status}:${sample.employeeId}:${sample.dateKey}`,
      policySnapshot: { minNoticeDays: 3, waitlistEnabled: true, autoApprove: false },
      submittedAt: new Date("2026-12-04T02:00:00.000Z"),
      slaDueAt: awaitingDecision ? new Date("2026-12-05T02:00:00.000Z") : null,
      expiresAt: sample.status === "EXPIRED" ? zonedDateTimeToUtc(sample.dateKey, "00:00", TIME_ZONE) : null,
      cancelledAt: sample.status === "CANCELLED" ? now : null,
    });
    requestDates.push({
      id: randomUUID(),
      requestId,
      userId: agent.id,
      siteId,
      lobId: shift.lobId,
      date: dateValue(sample.dateKey),
      bucket,
      allocationId: allocation.id,
      status: dateStatus,
      queuedAt: sample.status === "WAITLISTED" ? new Date("2026-12-04T02:00:00.000Z") : null,
      waitlistPosition: sample.status === "WAITLISTED" ? 1 : null,
    });
  }

  const people = [
    { id: adminId, employeeId: "ADM001", name: "WFM Admin", email: "support@wfmcommons.com", role: "ADMIN" as const, lobId: null, teamId: null, supervisorId: null, isTeamLead: false },
    {
      id: directorId,
      employeeId: "DIR-MNL",
      name: "Manila Director+",
      email: "director@wfm.local",
      role: "DIRECTOR" as const,
      lobId: careId,
      teamId: teamIds[0],
      supervisorId: null,
      isTeamLead: false,
    },
    {
      id: careSchedulerId,
      employeeId: "SCH-CARE",
      name: "Care Scheduler",
      email: "scheduler.care@wfm.local",
      role: "SCHEDULER" as const,
      lobId: careId,
      teamId: teamIds[0],
      supervisorId: directorId,
      isTeamLead: false,
    },
    {
      id: salesSchedulerId,
      employeeId: "SCH-SALES",
      name: "Sales Scheduler",
      email: "scheduler.sales@wfm.local",
      role: "SCHEDULER" as const,
      lobId: salesId,
      teamId: teamIds[2],
      supervisorId: directorId,
      isTeamLead: false,
    },
    {
      id: careLeadId,
      employeeId: "OPS-CARE",
      name: "Care Lead",
      email: "lead.care@wfm.local",
      role: "OPS_LEADER" as const,
      lobId: careId,
      teamId: teamIds[0],
      supervisorId: directorId,
      isTeamLead: true,
    },
    {
      id: salesLeadId,
      employeeId: "OPS-SALES",
      name: "Sales Lead",
      email: "lead.sales@wfm.local",
      role: "OPS_LEADER" as const,
      lobId: salesId,
      teamId: teamIds[2],
      supervisorId: directorId,
      isTeamLead: true,
    },
    ...agents.map((agent) => ({
      id: agent.id,
      employeeId: agent.employeeId,
      name: agent.name,
      email: agent.email,
      role: "AGENT" as const,
      lobId: lobForTeam(agent.teamIndex),
      teamId: teamIds[agent.teamIndex],
      supervisorId: agent.teamIndex < 2 ? careLeadId : salesLeadId,
      isTeamLead: agent.isTeamLead,
      personalEmail: agent.personalEmail,
      hireDate: agent.hireDate,
    })),
  ];

  await prisma.$executeRawUnsafe(`
    TRUNCATE TABLE
      rate_limit_buckets,
      system_settings,
      audit_logs,
      resend_webhook_events,
      email_templates,
      notification_preferences,
      notifications,
      swap_assignment_holds,
      shift_swap_requests,
      leave_request_dates,
      leave_balance_ledger,
      leave_requests,
      daily_vl_allocations,
      staffing_activations,
      over_under_entries,
      shift_assignment_revisions,
      shift_assignments,
      upload_batch_rows,
      upload_batches,
      holidays,
      blackout_dates,
      accrual_rules,
      peak_season_windows,
      leave_policies,
      leave_balances,
      leave_types,
      bucket_rules,
      sessions,
      accounts,
      verification_tokens,
      credentials,
      user_scopes,
      users,
      teams,
      lobs,
      sites
    CASCADE
  `);

  await prisma.site.create({
    data: { id: siteId, code: "MNL", name: "Manila", timezone: TIME_ZONE },
  });
  await prisma.lob.createMany({
    data: [
      { id: careId, siteId, code: "CARE", name: "Care" },
      { id: salesId, siteId, code: "SALES", name: "Sales" },
    ],
  });
  await prisma.team.createMany({
    data: [
      { id: teamIds[0], siteId, lobId: careId, code: "CARE-A", name: "Care Alpha" },
      { id: teamIds[1], siteId, lobId: careId, code: "CARE-B", name: "Care Beta" },
      { id: teamIds[2], siteId, lobId: salesId, code: "SALES-A", name: "Sales Alpha" },
      { id: teamIds[3], siteId, lobId: salesId, code: "SALES-B", name: "Sales Beta" },
    ],
  });
  await prisma.user.createMany({
    data: people.map((person) => ({
      id: person.id,
      employeeId: person.employeeId,
      name: person.name,
      email: person.email,
      personalEmail: "personalEmail" in person ? person.personalEmail : `${person.email.split("@")[0]}.personal@example.com`,
      role: person.role,
      status: "ACTIVE",
      siteId,
      lobId: person.lobId,
      teamId: person.teamId,
      supervisorId: person.supervisorId,
      jobTitle:
        person.role === "AGENT"
          ? person.isTeamLead
            ? "Team Lead"
            : "Customer Service Representative"
          : person.role === "OPS_LEADER"
            ? "Ops Leader"
            : person.role === "SCHEDULER"
              ? "Scheduler"
              : person.role === "DIRECTOR"
                ? "Director+"
                : "Administrator",
      isTeamLead: person.isTeamLead,
      hireDate: "hireDate" in person ? person.hireDate : dateValue("2015-01-15"),
    })),
  });
  await prisma.credential.createMany({
    data: people.map((person) => ({
      userId: person.id,
      passwordHash: person.role === "ADMIN" ? adminPasswordHash : passwordHash,
    })),
  });
  await prisma.userScope.createMany({
    data: [
      { id: randomUUID(), userId: directorId, siteId, lobId: careId, teamId: null, lobKey: careId, teamKey: "" },
      { id: randomUUID(), userId: directorId, siteId, lobId: salesId, teamId: null, lobKey: salesId, teamKey: "" },
      { id: randomUUID(), userId: careSchedulerId, siteId, lobId: careId, teamId: null, lobKey: careId, teamKey: "" },
      { id: randomUUID(), userId: salesSchedulerId, siteId, lobId: salesId, teamId: null, lobKey: salesId, teamKey: "" },
      { id: randomUUID(), userId: careLeadId, siteId, lobId: careId, teamId: null, lobKey: careId, teamKey: "" },
      { id: randomUUID(), userId: salesLeadId, siteId, lobId: salesId, teamId: null, lobKey: salesId, teamKey: "" },
    ],
  });
  await prisma.bucketRule.createMany({
    data: RULES.map((rule) => ({
      id: randomUUID(),
      siteId,
      lobId: null,
      scopeKey: "",
      bucket: rule.bucket,
      shiftStartFromMinute: rule.from,
      shiftStartToMinute: rule.to,
      coverageStartMinute: rule.from,
      coverageEndMinute: rule.to,
    })),
  });
  await prisma.leaveType.createMany({
    data: [
      { id: vlId, siteId, code: "VL", name: "Vacation Leave", requiresAllocation: true, color: "#9a4d12" },
      { id: randomUUID(), siteId, code: "SL", name: "Sick Leave", requiresAllocation: false, color: "#3d6b58" },
      { id: randomUUID(), siteId, code: "EL", name: "Emergency Leave", requiresAllocation: false, color: "#8c3a4b" },
    ],
  });
  await prisma.leavePolicy.create({
    data: {
      id: randomUUID(),
      siteId,
      lobId: null,
      scopeKey: "",
      leaveTypeId: vlId,
      minNoticeDays: 3,
      maxConsecutiveDays: 5,
      maxPerMonth: 5,
      waitlistEnabled: true,
      priorityBySeniority: true,
      maxTeamLeadsOnLeavePerBucket: 1,
    },
  });
  await prisma.accrualRule.create({
    data: {
      id: randomUUID(),
      siteId,
      lobId: null,
      scopeKey: "",
      leaveTypeId: vlId,
      amountPerMonth: 1.25,
      maxBalance: 30,
    },
  });
  await prisma.holiday.createMany({
    data: [
      { id: randomUUID(), siteId, scopeKey: "", date: dateValue("2026-12-08"), name: "Immaculate Conception", createdById: adminId },
      { id: randomUUID(), siteId, scopeKey: "", date: dateValue("2026-12-25"), name: "Christmas Day", createdById: adminId },
      { id: randomUUID(), siteId, scopeKey: "", date: dateValue("2026-12-30"), name: "Rizal Day", createdById: adminId },
    ],
  });
  await prisma.blackoutDate.create({
    data: {
      id: randomUUID(),
      siteId,
      scopeKey: "",
      date: dateValue("2026-12-24"),
      reason: "Christmas Eve coverage",
      createdById: adminId,
    },
  });
  await prisma.uploadBatch.createMany({
    data: [
      { id: scheduleBatchId, kind: "SCHEDULE", status: "COMMITTED", siteId, fileName: "seed-schedule.csv", uploadedById: careSchedulerId, rowCount: shifts.length, committedAt: now },
      { id: staffingBatchId, kind: "OVER_UNDER", status: "COMMITTED", siteId, fileName: "seed-over-under.csv", uploadedById: careSchedulerId, rowCount: intervals.length, committedAt: now },
    ],
  });
  await chunks(shifts, 400, (part) =>
    prisma.shiftAssignment.createMany({
      data: part.map(({ dateKey: _dateKey, ...row }) => row),
    }),
  );
  await chunks(intervals, 400, (part) => prisma.overUnderEntry.createMany({ data: part }));
  await prisma.staffingActivation.createMany({
    data: [careId, salesId].flatMap((lobId) =>
      DATES.map((dateKey) => ({
        id: randomUUID(),
        siteId,
        lobId,
        date: dateValue(dateKey),
        batchId: staffingBatchId,
        active: true,
      })),
    ),
  });
  await prisma.dailyVLAllocation.createMany({
    data: allocations.map(({ dateKey: _dateKey, ...row }) => row),
  });
  await prisma.leaveRequest.createMany({ data: requests });
  await prisma.leaveRequestDate.createMany({ data: requestDates });
  await prisma.shiftAssignmentRevision.createMany({ data: revisions });

  const ledger: Prisma.LeaveBalanceLedgerCreateManyInput[] = [];
  const balances = people.map((person) => {
    const adjustment = balanceAdjustments.get(person.id) ?? { used: 0, pending: 0 };
    const available = 15 - adjustment.used - adjustment.pending;
    ledger.push({
      id: randomUUID(),
      userId: person.id,
      leaveTypeId: vlId,
      year: 2026,
      delta: 15,
      reason: "ACCRUAL",
      note: "Seed opening balance",
      balanceAfter: 15,
      createdAt: now,
    });
    if (adjustment.pending > 0) {
      ledger.push({
        id: randomUUID(),
        userId: person.id,
        leaveTypeId: vlId,
        year: 2026,
        delta: -adjustment.pending,
        reason: "RESERVE",
        balanceAfter: available,
        createdAt: now,
      });
    }
    if (adjustment.used > 0) {
      ledger.push({
        id: randomUUID(),
        userId: person.id,
        leaveTypeId: vlId,
        year: 2026,
        delta: -adjustment.used,
        reason: "APPROVAL",
        balanceAfter: available,
        createdAt: now,
      });
    }
    return {
      id: randomUUID(),
      userId: person.id,
      leaveTypeId: vlId,
      year: 2026,
      accrued: 15,
      used: adjustment.used,
      pending: adjustment.pending,
      adjustment: 0,
    };
  });
  await prisma.leaveBalance.createMany({ data: balances });
  await prisma.leaveBalanceLedger.createMany({ data: ledger });
  await prisma.auditLog.createMany({ data: audits });
  await prisma.systemSetting.createMany({
    data: [
      { id: randomUUID(), siteId, key: "allocationTieBreak", value: ["OPENER", "MID", "CLOSER"], updatedById: adminId },
      { id: randomUUID(), siteId, key: "swapTeamScope", value: "CROSS_TEAM", updatedById: adminId },
      { id: randomUUID(), siteId, key: "availabilityThresholds", value: { availableAtLeast: 3, limitedAtLeast: 1 }, updatedById: adminId },
      {
        id: randomUUID(),
        siteId,
        key: "approvalHierarchy",
        value: {
          swap: { requireOps: true, finalApprover: "SCHEDULER" },
          leave: { requireOps: false, finalApprover: "SCHEDULER" },
          scheduleChange: { requireOps: false, finalApprover: "SCHEDULER" },
        },
        updatedById: adminId,
      },
    ],
  });
  await prisma.emailTemplate.createMany({
    data: [
      ["vl-received", "We received your vacation leave request"],
      ["vl-approved", "Your vacation leave is approved"],
      ["vl-rejected", "Your vacation leave was not approved"],
      ["vl-cancelled", "Your vacation leave was cancelled"],
      ["waitlist-promoted", "A vacation leave slot opened for you"],
      ["approver-reminder", "A vacation leave request is waiting"],
      ["scheduler-digest", "WFM Commons daily digest"],
      ["schedule-published", "Your schedule was updated"],
    ].map(([key, subject]) => ({
      id: randomUUID(),
      siteId,
      key,
      subject,
      enabled: true,
      updatedById: adminId,
    })),
  });

  console.log(`Seeded Manila: ${people.length} users, ${shifts.length} shifts, ${allocations.length} VL plans.`);
  await prisma.$disconnect();
}

main().catch(async (error: unknown) => {
  console.error(error instanceof Error ? error.message : "Seed failed");
  process.exitCode = 1;
});
