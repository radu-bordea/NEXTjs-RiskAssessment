import Link from "next/link";
import { auth } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";
import prisma from "@/lib/prisma";
import { seesAllRecords } from "@/lib/recordAccess";
import {
  ACTION_LABEL,
  MODULE_LABEL,
  type ActivityActionKey,
  type ActivityModuleKey,
} from "@/lib/activityLog";
import LocalDateTime from "@/components/LocalDateTime";

/**
 * ActivityLogPage — /activitylog
 *
 * Full history of every action in all 4 modules, newest first:
 * date · user / vessel · record · module · action.
 *
 * - 25 rows per page (?page=2, ?page=3 …). The table scrolls inside a box,
 *   so the page never grows taller than the screen.
 * - No filters (client's request).
 * - Access: ADMIN / MANAGER see everyone's actions; MEMBER (vessel) sees only
 *   its own — same rule as the module dashboards.
 * - Rows come from the ActivityLog table (written by lib/activityLog.ts).
 *   "Imported" rows were rebuilt from records that existed before the log
 *   was switched on, so their times are approximate.
 */

const PAGE_SIZE = 25;

/** Module badge = the module button colours (Risk green, Observation amber, Safety light blue, Permits dark blue) */
const MODULE_BADGE: Record<ActivityModuleKey, string> = {
  RISK: "bg-[#E1F5EE] text-[#0F6E56] dark:bg-emerald-900/30 dark:text-emerald-300",
  OBSERVATION: "bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300",
  SAFETY_MEETING: "bg-blue-100 text-blue-900 dark:bg-blue-900/30 dark:text-blue-300",
  WORK_PERMIT: "bg-blue-900 text-white dark:bg-blue-800",
};

const ACTION_BADGE: Record<ActivityActionKey, string> = {
  CREATED: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200",
  DRAFT_CREATED: "bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400",
  DRAFT_SAVED: "bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400",
  COMPLETED: "bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400",
  ISSUED: "bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400",
  CLOSED_OUT: "bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400",
  UPLOADED: "bg-teal-50 text-teal-700 dark:bg-teal-900/30 dark:text-teal-400",
  EDITED: "bg-violet-50 text-violet-700 dark:bg-violet-900/30 dark:text-violet-400",
  DELETED: "bg-red-50 text-red-700 dark:bg-red-900/30 dark:text-red-400",
};

/** Where a record opens (Toolbox Talk Cards have no page of their own) */
function recordHref(module: ActivityModuleKey, recordType: string, id: string) {
  if (recordType === "Toolbox Talk Card") return null;
  switch (module) {
    case "RISK":
      return `/dashboard/risks/${id}`;
    case "OBSERVATION":
      return `/observationdashboard/observations/${id}`;
    case "SAFETY_MEETING":
      return `/safetymeetingsdashboard/meetings/${id}`;
    case "WORK_PERMIT":
      return `/workpermitsdashboard/${id}`;
  }
}

export default async function ActivityLogPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const { userId } = await auth();
  if (!userId) redirect("/sign-in");

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, role: true },
  });
  if (!user) redirect("/");

  const where = seesAllRecords(user) ? {} : { userId: user.id };

  const total = await prisma.activityLog.count({ where });
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const requested = Number.parseInt((await searchParams).page ?? "1", 10);
  const page = Number.isFinite(requested)
    ? Math.min(Math.max(requested, 1), totalPages)
    : 1;

  const rows = await prisma.activityLog.findMany({
    where,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip: (page - 1) * PAGE_SIZE,
    take: PAGE_SIZE,
  });

  // Which records on this page still exist → those get a link
  const idsOf = (m: ActivityModuleKey) =>
    rows
      .filter((r) => r.module === m && r.recordId && r.recordType !== "Toolbox Talk Card")
      .map((r) => r.recordId as string);
  const [risks, observations, meetings, permits] = await Promise.all([
    prisma.risk.findMany({ where: { id: { in: idsOf("RISK") } }, select: { id: true } }),
    prisma.observation.findMany({ where: { id: { in: idsOf("OBSERVATION") } }, select: { id: true } }),
    prisma.safetyMeeting.findMany({ where: { id: { in: idsOf("SAFETY_MEETING") } }, select: { id: true } }),
    prisma.workPermit.findMany({ where: { id: { in: idsOf("WORK_PERMIT") } }, select: { id: true } }),
  ]);
  const existing = new Set([...risks, ...observations, ...meetings, ...permits].map((r) => r.id));

  const first = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const last = Math.min(page * PAGE_SIZE, total);
  const pageLink = (p: number) => (p <= 1 ? "/activitylog" : `/activitylog?page=${p}`);
  const btn =
    "text-xs px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 font-medium transition-colors";
  const btnOn = `${btn} hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200`;
  const btnOff = `${btn} text-slate-300 dark:text-slate-600 pointer-events-none`;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 px-6 md:px-10 py-10 font-sans">
      <div className="max-w-350 mx-auto">
        {/* ── Header ─────────────────────────────────────────────────── */}
        <div className="flex items-center justify-between mb-6 flex-wrap gap-4">
          <div>
            <p className="text-xs uppercase tracking-widest text-emerald-600 dark:text-emerald-400 font-medium mb-2">
              History Logs
            </p>
            <h1 className="text-3xl font-extrabold tracking-tight text-slate-800 dark:text-white">
              QHSE Activity Log
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-2">
              Every action in Risk Assessment, Observation Cards, Safety Meetings
              and Work Permits, newest first.
              {!seesAllRecords(user) && " You see the actions of your own vessel account."}
            </p>
          </div>
          <Link
            href="/"
            className="text-xs px-3 py-1.5 rounded-lg border border-emerald-200 hover:bg-emerald-50 dark:hover:bg-slate-800 transition-colors font-medium"
          >
            ← Home
          </Link>
        </div>

        {/* ── Table — scrolls inside the box ─────────────────────────── */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm">
          {rows.length === 0 ? (
            <p className="text-sm text-slate-400 py-16 text-center">No activity yet.</p>
          ) : (
            <div className="max-h-[calc(100vh-18rem)] min-h-64 overflow-auto">
              <table className="w-full text-sm">
                <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-800">
                  <tr className="text-left text-xs text-slate-500 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700">
                    <th className="py-3 px-4 font-semibold">Date</th>
                    <th className="py-3 px-4 font-semibold">User / Vessel</th>
                    <th className="py-3 px-4 font-semibold">Record</th>
                    <th className="py-3 px-4 font-semibold">Module</th>
                    <th className="py-3 px-4 font-semibold">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => {
                    const mod = r.module as ActivityModuleKey;
                    const action = r.action as ActivityActionKey;
                    const href =
                      r.recordId && action !== "DELETED" && existing.has(r.recordId)
                        ? recordHref(mod, r.recordType, r.recordId)
                        : null;
                    return (
                      <tr
                        key={r.id}
                        className="border-b border-slate-100 dark:border-slate-800 hover:bg-slate-50/60 dark:hover:bg-slate-800/40"
                      >
                        <td className="py-2.5 px-4 text-slate-500 whitespace-nowrap">
                          <LocalDateTime iso={r.createdAt.toISOString()} />
                          {r.imported && (
                            <span
                              className="ml-1.5 text-[10px] text-slate-400"
                              title="Rebuilt from an existing record when the log was switched on — time is approximate"
                            >
                              ≈ imported
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-4 text-slate-700 dark:text-slate-200 whitespace-nowrap">
                          {r.userName}
                        </td>
                        <td className="py-2.5 px-4 max-w-96">
                          <div className="truncate" title={r.recordLabel}>
                            {href ? (
                              <Link href={href} className="text-blue-600 dark:text-blue-400 hover:underline">
                                {r.recordLabel}
                              </Link>
                            ) : (
                              <span className="text-slate-700 dark:text-slate-200">{r.recordLabel}</span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-400">{r.recordType}</div>
                        </td>
                        <td className="py-2.5 px-4 whitespace-nowrap">
                          <span className={`text-[11px] px-2 py-0.5 rounded-full font-medium ${MODULE_BADGE[mod]}`}>
                            {MODULE_LABEL[mod]}
                          </span>
                        </td>
                        <td className="py-2.5 px-4 whitespace-nowrap">
                          <span className={`text-[11px] px-2 py-0.5 rounded-full font-medium ${ACTION_BADGE[action]}`}>
                            {ACTION_LABEL[action]}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* ── Pagination ───────────────────────────────────────────── */}
          <div className="flex items-center justify-between flex-wrap gap-3 px-4 py-3 border-t border-slate-200 dark:border-slate-800">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {total === 0 ? "0 entries" : `${first}–${last} of ${total} entries`} · Page {page} of {totalPages}
            </p>
            <div className="flex items-center gap-2">
              <Link href={pageLink(1)} className={page > 1 ? btnOn : btnOff} aria-disabled={page <= 1}>
                « Newest
              </Link>
              <Link href={pageLink(page - 1)} className={page > 1 ? btnOn : btnOff} aria-disabled={page <= 1}>
                ‹ Newer
              </Link>
              <Link href={pageLink(page + 1)} className={page < totalPages ? btnOn : btnOff} aria-disabled={page >= totalPages}>
                Older ›
              </Link>
              <Link href={pageLink(totalPages)} className={page < totalPages ? btnOn : btnOff} aria-disabled={page >= totalPages}>
                Oldest »
              </Link>
            </div>
          </div>
        </div>

        <p className="text-[11px] text-slate-400 mt-3">
          All times shown in your device&apos;s local time. “≈ imported” rows were rebuilt from records that existed
          before the log started, so their times are approximate; deletions from before that day are not known.
        </p>
      </div>
    </div>
  );
}