import prisma from "@/lib/prisma"
import { ownRecordsWhere } from "@/lib/recordAccess"

/**
 * homeDashboard — real data for the signed-in home page (HomeDashboard)
 *
 * Location: lib/homeDashboard.ts
 *
 * Same access rules as the module dashboards and Project Analytics:
 *  - ADMIN / MANAGER → all vessels
 *  - MEMBER (vessel) → only the records it created
 * Risk templates are a shared library, not activity → left out of the numbers.
 *
 * Everything is serialised to plain values (dates as ISO strings),
 * because HomeDashboard is a client component.
 */

type Viewer = { id: string; role: string }

export type ModuleStat = {
  key: "risk" | "observation" | "safety" | "permits"
  label: string
  icon: string
  total: number
  thisMonth: number
  drafts: number
  href: string
}

export type AttentionItem = {
  label: string
  sub: string
  value: number
  href: string
  tone: "warning" | "critical" | "info"
}

export type TrendPoint = {
  month: string
  riskAssessments: number
  observationCards: number
  safetyMeetings: number
  workPermits: number
}

export type RecentItem = {
  id: string
  /** ISO string — last change */
  date: string
  module: "Risk" | "Observation" | "Safety Meeting" | "Work Permit"
  title: string
  vessel: string | null
  state: string
  href: string
}

export type HomeDashboardData = {
  modules: ModuleStat[]
  attention: AttentionItem[]
  trend: TrendPoint[]
  recent: RecentItem[]
}

/** First day of the month, `monthsBack` months ago (0 = this month) */
function monthStart(monthsBack: number) {
  const now = new Date()
  return new Date(now.getFullYear(), now.getMonth() - monthsBack, 1)
}

export async function getHomeDashboardData(viewer: Viewer): Promise<HomeDashboardData> {
  const own = ownRecordsWhere(viewer)
  const riskWhere = { ...own, state: { not: "TEMPLATE" as const } }
  const thisMonth = monthStart(0)
  const sixMonthsAgo = monthStart(5)
  const now = new Date()

  const [
    riskTotal, riskMonth, riskDrafts,
    obsTotal, obsMonth, obsDrafts,
    smTotal, smMonth, smDrafts,
    wpTotal, wpMonth, wpDrafts, wpOpen, wpExpired,
    riskDates, obsDates, smDates, wpDates,
    recentRisks, recentObs, recentSm, recentWp,
  ] = await Promise.all([
    // ── Totals, this month, drafts ──
    prisma.risk.count({ where: riskWhere }),
    prisma.risk.count({ where: { ...riskWhere, createdAt: { gte: thisMonth } } }),
    prisma.risk.count({ where: { ...own, state: "DRAFT" } }),

    prisma.observation.count({ where: own }),
    prisma.observation.count({ where: { ...own, createdAt: { gte: thisMonth } } }),
    prisma.observation.count({ where: { ...own, state: "DRAFT" } }),

    prisma.safetyMeeting.count({ where: own }),
    prisma.safetyMeeting.count({ where: { ...own, createdAt: { gte: thisMonth } } }),
    prisma.safetyMeeting.count({ where: { ...own, state: "DRAFT" } }),

    prisma.workPermit.count({ where: own }),
    prisma.workPermit.count({ where: { ...own, issueDate: { gte: thisMonth } } }),
    prisma.workPermit.count({ where: { ...own, state: "DRAFT" } }),
    // Issued but not closed out yet
    prisma.workPermit.count({ where: { ...own, state: "COMPLETED" } }),
    // Issued, "valid to" already passed, still not closed out
    prisma.workPermit.count({ where: { ...own, state: "COMPLETED", validTo: { lt: now } } }),

    // ── Dates for the 6-month trend (same rules as Project Analytics) ──
    prisma.risk.findMany({ where: { ...riskWhere, createdAt: { gte: sixMonthsAgo } }, select: { createdAt: true } }),
    prisma.observation.findMany({ where: { ...own, createdAt: { gte: sixMonthsAgo } }, select: { createdAt: true } }),
    prisma.safetyMeeting.findMany({ where: { ...own, createdAt: { gte: sixMonthsAgo } }, select: { createdAt: true } }),
    // Permits count in the month they were ISSUED
    prisma.workPermit.findMany({ where: { ...own, issueDate: { gte: sixMonthsAgo } }, select: { issueDate: true } }),

    // ── Latest changes in each module ──
    prisma.risk.findMany({
      where: riskWhere,
      orderBy: { updatedAt: "desc" },
      take: 8,
      select: { id: true, ref: true, workActivity: true, vesselDepartment: true, state: true, updatedAt: true },
    }),
    prisma.observation.findMany({
      where: own,
      orderBy: { updatedAt: "desc" },
      take: 8,
      select: { id: true, title: true, vesselProject: true, state: true, updatedAt: true },
    }),
    prisma.safetyMeeting.findMany({
      where: own,
      orderBy: { updatedAt: "desc" },
      take: 8,
      select: { id: true, activityTask: true, vesselInstallation: true, state: true, updatedAt: true },
    }),
    prisma.workPermit.findMany({
      where: own,
      orderBy: { updatedAt: "desc" },
      take: 8,
      select: { id: true, permitNo: true, name: true, vessel: true, state: true, updatedAt: true },
    }),
  ])

  // ── Module cards ──
  const modules: ModuleStat[] = [
    { key: "risk", label: "Risk Assessments", icon: "🔒", total: riskTotal, thisMonth: riskMonth, drafts: riskDrafts, href: "/dashboard" },
    { key: "observation", label: "Observation Cards", icon: "👁", total: obsTotal, thisMonth: obsMonth, drafts: obsDrafts, href: "/observationdashboard" },
    { key: "safety", label: "Safety Meetings", icon: "📋", total: smTotal, thisMonth: smMonth, drafts: smDrafts, href: "/safetymeetingsdashboard" },
    { key: "permits", label: "Work Permits", icon: "📝", total: wpTotal, thisMonth: wpMonth, drafts: wpDrafts, href: "/workpermitsdashboard" },
  ]

  // ── Attention required — only things that need someone to act ──
  const attention: AttentionItem[] = [
    { label: "Work permits past “valid to”", sub: "Issued, time expired, not closed out", value: wpExpired, href: "/workpermitsdashboard", tone: "critical" },
    { label: "Work permits not closed out", sub: "Issued, waiting for close-out", value: wpOpen, href: "/workpermitsdashboard", tone: "warning" },
    { label: "Risk assessment drafts", sub: "Not completed yet", value: riskDrafts, href: "/dashboard", tone: "info" },
    { label: "Observation card drafts", sub: "Not completed yet", value: obsDrafts, href: "/observationdashboard", tone: "info" },
    { label: "Safety meeting drafts", sub: "Not completed yet", value: smDrafts, href: "/safetymeetingsdashboard", tone: "info" },
    { label: "Work permit drafts", sub: "Not issued yet", value: wpDrafts, href: "/workpermitsdashboard", tone: "info" },
  ]

  // ── 6-month trend ──
  const inMonth = (dates: Date[], start: Date) => {
    const end = new Date(start.getFullYear(), start.getMonth() + 1, 1)
    return dates.filter((d) => d >= start && d < end).length
  }
  const trend: TrendPoint[] = [5, 4, 3, 2, 1, 0].map((back) => {
    const start = monthStart(back)
    return {
      month: start.toLocaleDateString("en-GB", { month: "short" }),
      riskAssessments: inMonth(riskDates.map((r) => r.createdAt), start),
      observationCards: inMonth(obsDates.map((o) => o.createdAt), start),
      safetyMeetings: inMonth(smDates.map((s) => s.createdAt), start),
      workPermits: inMonth(wpDates.map((w) => w.issueDate), start),
    }
  })

  // ── Recent activity — newest 8 across all modules ──
  const recent: RecentItem[] = [
    ...recentRisks.map((r) => ({
      id: `risk-${r.id}`,
      date: r.updatedAt.toISOString(),
      module: "Risk" as const,
      title: `${r.ref} · ${r.workActivity}`,
      vessel: r.vesselDepartment,
      state: r.state,
      href: `/dashboard/risks/${r.id}`,
    })),
    ...recentObs.map((o) => ({
      id: `obs-${o.id}`,
      date: o.updatedAt.toISOString(),
      module: "Observation" as const,
      title: o.title,
      vessel: o.vesselProject,
      state: o.state,
      href: `/observationdashboard/observations/${o.id}`,
    })),
    ...recentSm.map((s) => ({
      id: `sm-${s.id}`,
      date: s.updatedAt.toISOString(),
      module: "Safety Meeting" as const,
      title: s.activityTask || "Safety meeting",
      vessel: s.vesselInstallation,
      state: s.state,
      href: `/safetymeetingsdashboard/meetings/${s.id}`,
    })),
    ...recentWp.map((w) => ({
      id: `wp-${w.id}`,
      date: w.updatedAt.toISOString(),
      module: "Work Permit" as const,
      title: `${w.permitNo} · ${w.name}`,
      vessel: w.vessel,
      state: w.state,
      href: `/workpermitsdashboard/${w.id}`,
    })),
  ]
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 8)

  return { modules, attention, trend, recent }
}