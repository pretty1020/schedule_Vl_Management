export type DemoAccount = {
  email: string;
  label: string;
  role: string;
  landsOn: string;
};

export const DEMO_ACCOUNTS: DemoAccount[] = [
  {
    email: "support@wfmcommons.com",
    label: "Admin",
    role: "ADMIN",
    landsOn: "/admin/users",
  },
  {
    email: "scheduler.care@wfm.local",
    label: "Care scheduler",
    role: "SCHEDULER",
    landsOn: "/console/dashboard",
  },
  {
    email: "scheduler.sales@wfm.local",
    label: "Sales scheduler",
    role: "SCHEDULER",
    landsOn: "/console/dashboard",
  },
  {
    email: "lead.care@wfm.local",
    label: "Care ops lead",
    role: "OPS_LEADER",
    landsOn: "/console/dashboard",
  },
  {
    email: "lead.sales@wfm.local",
    label: "Sales ops lead",
    role: "OPS_LEADER",
    landsOn: "/console/dashboard",
  },
  {
    email: "director@wfm.local",
    label: "Director+",
    role: "DIRECTOR",
    landsOn: "/console/dashboard",
  },
  {
    email: "a001@wfm.local",
    label: "Agent A001",
    role: "AGENT",
    landsOn: "/schedule",
  },
  {
    email: "a002@wfm.local",
    label: "Agent A002",
    role: "AGENT",
    landsOn: "/schedule",
  },
  {
    email: "a031@wfm.local",
    label: "Agent A031",
    role: "AGENT",
    landsOn: "/schedule",
  },
];
