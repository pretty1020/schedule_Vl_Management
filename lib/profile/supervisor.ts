import { prisma } from "@/lib/db/prisma";
import { ROLE_LABELS, type Role } from "@/lib/auth/permissions";

export type ProfileSupervisor = {
  id: string;
  name: string;
  employeeId: string;
  email: string;
  role: Role;
  roleLabel: string;
  jobTitle: string | null;
};

export type UserProfile = {
  id: string;
  name: string;
  employeeId: string;
  email: string;
  role: Role;
  roleLabel: string;
  jobTitle: string | null;
  isAgent: boolean;
  lobCode: string | null;
  teamCode: string | null;
  supervisor: ProfileSupervisor | null;
};

export async function loadUserProfile(userId: string): Promise<UserProfile> {
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: {
      id: true,
      name: true,
      employeeId: true,
      email: true,
      role: true,
      jobTitle: true,
      lob: { select: { code: true } },
      team: { select: { code: true } },
      supervisor: {
        select: {
          id: true,
          name: true,
          employeeId: true,
          email: true,
          role: true,
          jobTitle: true,
        },
      },
    },
  });

  return {
    id: user.id,
    name: user.name,
    employeeId: user.employeeId,
    email: user.email,
    role: user.role as Role,
    roleLabel: ROLE_LABELS[user.role as Role] ?? user.role,
    jobTitle: user.jobTitle,
    isAgent: user.role === "AGENT",
    lobCode: user.lob?.code ?? null,
    teamCode: user.team?.code ?? null,
    supervisor: user.supervisor
      ? {
          id: user.supervisor.id,
          name: user.supervisor.name,
          employeeId: user.supervisor.employeeId,
          email: user.supervisor.email,
          role: user.supervisor.role as Role,
          roleLabel: ROLE_LABELS[user.supervisor.role as Role] ?? user.supervisor.role,
          jobTitle: user.supervisor.jobTitle,
        }
      : null,
  };
}
