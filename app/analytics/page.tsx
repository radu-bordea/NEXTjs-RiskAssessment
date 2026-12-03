import { auth } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";
import prisma from "@/lib/prisma";
import { seesAllRisks } from "@/lib/riskAccess";
import { ownRecordsWhere } from "@/lib/recordAccess";
import Link from "next/link";
import AnalyticsCharts from "./_components/AnalyticsCharts";
import AnalyticsFilters from "./_components/AnalyticsFilters";
import DownloadPdfButton from "./_components/DownloadPdfButton";

/**
 * ProjectAnalyticsPage — /analytics
 *
 * Server component — fetches real counts and aggregates from all
 * live modules (Risk, Observation, SafetyMeeting, Work Permits).
 * Toolbox Talk Cards library is intentionally excluded from this page.
 *
 * Filters (date range + project/voyage name) come from URL search
 * params, set by the client-side AnalyticsFilters component.
 *
 * Access: ADMIN / MANAGER see all risks. MEMBER (vessel) sees only the risks
 * they created. Risk TEMPLATES are left out for everyone: they are the shared
 * library, not activity (same numbers as the home page). Observations + Safety Meetings + Work Permits:
 * MEMBER sees only their own.
 *
 * Work Permits: one table for form AND uploaded permits. Filtered and charted by
 * issueDate (an old paper permit uploaded today still counts in its own month).
 *
 * Field name note: Risk uses `projectVoyage`, SafetyMeeting currently
 * uses `projectSurvey` (same concept, different name for historical
 * reasons — kept as-is for now, to be unified later). Observation
 * doesn't have this field yet.
 */
export default async function ProjectAnalyticsPage({
  searchParams,
}: {
  searchParams: Promise<{
    dateFrom?: string;
    dateTo?: string;
    project?: string;
  }>;
}) {
  const { userId } = await auth();
  if (!userId) redirect("/sign-in");

  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) redirect("/sign-in");

  /** Risk access — MEMBER only counts their own risks; templates never count (library, not activity) */
  const riskAccessWhere = {
    ...(seesAllRisks(user) ? {} : { createdById: user.id }),
    state: { not: "TEMPLATE" as const },
  };

  /** Observation access — MEMBER only counts their own observations */
  const observationAccessWhere = ownRecordsWhere(user);

  /** Safety Meeting access — MEMBER only counts their own meetings */
  const safetyMeetingAccessWhere = ownRecordsWhere(user);

  /** Work Permit access — MEMBER only counts their own permits */
  const workPermitAccessWhere = ownRecordsWhere(user);

  const { dateFrom, dateTo, project } = await searchParams;

  // ─── Build shared date range filter ────────────────────────────────
  // "Date To" includes the WHOLE day: keep records before the start of the
  // NEXT day (e.g. Date To = 29 Nov → before 30 Nov 00:00).
  const dateFilter: { gte?: Date; lt?: Date } = {};
  if (dateFrom) dateFilter.gte = new Date(dateFrom);
  if (dateTo) {
    dateFilter.lt = new Date(new Date(dateTo).getTime() + 24 * 60 * 60 * 1000);
  }
  const hasDateFilter = Object.keys(dateFilter).length > 0;

  const projectSearch = project?.trim() ?? "";
  const isUnassignedFilter = projectSearch === "__UNASSIGNED__";

  // ─── Fetch distinct project/voyage values across Risk + SafetyMeeting ──
  const [riskProjects, safetyMeetingProjects, observationProjects, workPermitProjects] =
    await Promise.all([
      prisma.risk.findMany({
        where: { ...riskAccessWhere, projectVoyage: { not: null } },
        select: { projectVoyage: true },
        distinct: ["projectVoyage"],
      }),
      prisma.safetyMeeting.findMany({
        where: { ...safetyMeetingAccessWhere, projectSurvey: { not: "" } },
        select: { projectSurvey: true },
        distinct: ["projectSurvey"],
      }),
      prisma.observation.findMany({
        where: { ...observationAccessWhere, projectVoyage: { not: null } },
        select: { projectVoyage: true },
        distinct: ["projectVoyage"],
      }),
      prisma.workPermit.findMany({
        where: { ...workPermitAccessWhere, projectVoyage: { not: null } },
        select: { projectVoyage: true },
        distinct: ["projectVoyage"],
      }),
    ]);

  const allProjectNames = Array.from(
    new Set([
      ...riskProjects.map((r) => r.projectVoyage).filter(Boolean),
      ...safetyMeetingProjects.map((s) => s.projectSurvey).filter(Boolean),
      ...observationProjects.map((o) => o.projectVoyage).filter(Boolean),
      ...workPermitProjects.map((w) => w.projectVoyage).filter(Boolean),
    ]),
  ).sort() as string[];

  // ─── Risk — filtered by initiationDate + projectVoyage ────────────
  const riskWhere: any = { ...riskAccessWhere };
  if (hasDateFilter) riskWhere.initiationDate = dateFilter;
  if (isUnassignedFilter) {
    riskWhere.projectVoyage = null;
  } else if (projectSearch) {
    riskWhere.projectVoyage = projectSearch;
  }

  const filteredRisks = await prisma.risk.findMany({
    where: riskWhere,
    select: {
      id: true,
      ref: true,
      projectVoyage: true,
      state: true,
      initiationDate: true,
      createdAt: true,
    },
    orderBy: { initiationDate: "desc" },
  });

  // ─── Observation — filtered by date + projectVoyage ───────────────
  const observationWhere: any = { ...observationAccessWhere };
  if (hasDateFilter) observationWhere.date = dateFilter;
  if (isUnassignedFilter) {
    observationWhere.projectVoyage = null;
  } else if (projectSearch) {
    observationWhere.projectVoyage = projectSearch;
  }

  const filteredObservations = await prisma.observation.findMany({
    where: observationWhere,
    select: {
      id: true,
      title: true,
      observationType: true,
      state: true,
      date: true,
      createdAt: true,
    },
    orderBy: { date: "desc" },
  });

  // ─── SafetyMeeting — filtered by date + projectSurvey ─────────────
  const safetyMeetingWhere: any = { ...safetyMeetingAccessWhere };
  if (hasDateFilter) safetyMeetingWhere.date = dateFilter;
  if (isUnassignedFilter) {
    safetyMeetingWhere.projectSurvey = "";
  } else if (projectSearch) {
    safetyMeetingWhere.projectSurvey = projectSearch;
  }

  const filteredSafetyMeetings = await prisma.safetyMeeting.findMany({
    where: safetyMeetingWhere,
    select: {
      id: true,
      projectSurvey: true,
      state: true,
      date: true,
      createdAt: true,
    },
    orderBy: { date: "desc" },
  });

  // ─── WorkPermit — filtered by issueDate + projectVoyage ────────────
  const workPermitWhere: any = { ...workPermitAccessWhere };
  if (hasDateFilter) workPermitWhere.issueDate = dateFilter;
  if (isUnassignedFilter) {
    workPermitWhere.projectVoyage = null;
  } else if (projectSearch) {
    workPermitWhere.projectVoyage = projectSearch;
  }

  const filteredWorkPermits = await prisma.workPermit.findMany({
    where: workPermitWhere,
    select: {
      id: true,
      type: true,
      source: true,
      state: true,
      issueDate: true,
    },
    orderBy: { issueDate: "desc" },
  });

  // ─── Totals (post-filter) ───────────────────────────────────────────
  const riskTotal = filteredRisks.length;
  const observationTotal = filteredObservations.length;
  const safetyMeetingTotal = filteredSafetyMeetings.length;
  const workPermitTotal = filteredWorkPermits.length;

  // ─── Risk state breakdown — for pie chart ─────────────────────────
  const riskStateCounts: Record<string, number> = {};
  filteredRisks.forEach((r) => {
    riskStateCounts[r.state] = (riskStateCounts[r.state] ?? 0) + 1;
  });

  const riskStateData = ["COMPLETED", "DRAFT", "TEMPLATE"]
    .filter((state) => riskStateCounts[state] !== undefined)
    .map((state) => ({ name: state, value: riskStateCounts[state] }));

  // ─── Observation Type breakdown — for pie chart ───────────────────
  const observationTypeCounts: Record<string, number> = {};
  filteredObservations.forEach((o) => {
    const type = o.observationType ?? "Unspecified";
    observationTypeCounts[type] = (observationTypeCounts[type] ?? 0) + 1;
  });
  const observationTypeData = Object.entries(observationTypeCounts).map(
    ([name, value]) => ({ name, value }),
  );

  // ─── Observation state breakdown — for pie chart ──────────────────
  const observationStateCounts: Record<string, number> = {};
  filteredObservations.forEach((o) => {
    observationStateCounts[o.state] =
      (observationStateCounts[o.state] ?? 0) + 1;
  });

  // Force consistent order: COMPLETED first, then DRAFT
  const observationStateData = ["COMPLETED", "DRAFT"]
    .filter((state) => observationStateCounts[state] !== undefined)
    .map((state) => ({ name: state, value: observationStateCounts[state] }));

  // ─── Safety Meeting state breakdown — for pie chart ────────────────
  const safetyMeetingStateCounts: Record<string, number> = {};
  filteredSafetyMeetings.forEach((s) => {
    safetyMeetingStateCounts[s.state] =
      (safetyMeetingStateCounts[s.state] ?? 0) + 1;
  });

  const safetyMeetingStateData = ["COMPLETED", "DRAFT"]
    .filter((state) => safetyMeetingStateCounts[state] !== undefined)
    .map((state) => ({ name: state, value: safetyMeetingStateCounts[state] }));

  // ─── Work Permit breakdowns — type, state, source ──────────────────
  /** Counts per key, in a fixed order, leaving out keys with 0 */
  const countBy = <K extends string>(keys: { key: K; name: string }[], values: K[]) =>
    keys
      .map(({ key, name }) => ({ name, value: values.filter((v) => v === key).length }))
      .filter((d) => d.value > 0);

  const workPermitTypeData = countBy(
    [
      { key: "HOT_WORK", name: "Hot Work" },
      { key: "CONFINED_SPACE", name: "Confined Space" },
      { key: "WORKING_ALOFT", name: "Aloft / Overside" },
      { key: "OTHER", name: "Others" },
    ],
    filteredWorkPermits.map((w) => w.type),
  );

  const workPermitStateData = countBy(
    [
      { key: "CLOSED_OUT", name: "CLOSED-OUT" },
      { key: "COMPLETED", name: "COMPLETED" },
      { key: "DRAFT", name: "DRAFT" },
    ],
    filteredWorkPermits.map((w) => w.state),
  );

  const workPermitSourceData = countBy(
    [
      { key: "FORM", name: "Form" },
      { key: "MANUAL", name: "Uploaded PDF" },
    ],
    filteredWorkPermits.map((w) => w.source),
  );

  // ─── Monthly trend — last 6 months, respects filters ──────────────
  const now = new Date();
  const monthLabels: { label: string; year: number; month: number }[] = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    monthLabels.push({
      label: d.toLocaleDateString("en-GB", { month: "short" }),
      year: d.getFullYear(),
      month: d.getMonth(),
    });
  }

  const countInMonth = (
    records: { createdAt: Date }[],
    year: number,
    month: number,
  ) =>
    records.filter((r) => {
      const d = new Date(r.createdAt);
      return d.getFullYear() === year && d.getMonth() === month;
    }).length;

  const monthlyTrendData = monthLabels.map(({ label, year, month }) => ({
    month: label,
    riskAssessments: countInMonth(filteredRisks, year, month),
    observationCards: countInMonth(filteredObservations, year, month),
    safetyMeetings: countInMonth(filteredSafetyMeetings, year, month),
    // Permits count in the month they were ISSUED (see note at the top)
    workPermits: countInMonth(
      filteredWorkPermits.map((w) => ({ createdAt: w.issueDate })),
      year,
      month,
    ),
  }));

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 px-6 md:px-10 py-10 font-sans">
      <div className="max-w-350 mx-auto">
        {/* ── Header ─────────────────────────────────────────────────── */}
        <div className="flex items-center justify-between mb-6 flex-wrap gap-4">
          <div>
            <p className="text-xs uppercase tracking-widest text-emerald-600 dark:text-emerald-400 font-medium mb-2">
              Project Analytics
            </p>
            <h1 className="text-3xl font-extrabold tracking-tight text-slate-800 dark:text-white">
              Cross-Module Overview
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-2">
              Real-time data across Risk Assessment, Observation Cards,
              Safety Meetings and Work Permits.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <DownloadPdfButton targetId="analytics-content" />
            <Link
              href="/"
              className="text-xs px-3 py-1.5 rounded-lg border border-emerald-200 hover:bg-emerald-50 dark:hover:bg-slate-800 transition-colors font-medium"
            >
              ← Home
            </Link>
          </div>
        </div>

        {/* ── Filters — date range + project/voyage search ─────────────── */}
        <AnalyticsFilters
          dateFrom={dateFrom ?? ""}
          dateTo={dateTo ?? ""}
          project={project ?? ""}
          availableProjects={allProjectNames}
        />

        {/* ── Charts + Cards ─────────────────────────────────────────── */}
        <div id="analytics-content" className="p-6 bg-white dark:bg-slate-950">
          <div className="mb-6 pb-4 border-b border-slate-200 dark:border-slate-800">
            <h2 className="text-xl font-extrabold text-slate-800 dark:text-white">
              QHSE - Project Analytics
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
              Generated:{" "}
              {new Date().toLocaleDateString("en-GB", {
                day: "2-digit",
                month: "long",
                year: "numeric",
              })}
            </p>
          </div>

          <AnalyticsCharts
            riskTotal={riskTotal}
            observationTotal={observationTotal}
            safetyMeetingTotal={safetyMeetingTotal}
            workPermitTotal={workPermitTotal}
            riskStateData={riskStateData}
            observationTypeData={observationTypeData}
            observationStateData={observationStateData}
            safetyMeetingStateData={safetyMeetingStateData}
            workPermitTypeData={workPermitTypeData}
            workPermitStateData={workPermitStateData}
            workPermitSourceData={workPermitSourceData}
            monthlyTrendData={monthlyTrendData}
          />
        </div>
      </div>
    </div>
  );
}