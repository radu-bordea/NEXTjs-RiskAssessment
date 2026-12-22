"use client";

/**
 * HomeDashboard — Signed-in home page for MarineGuard
 *
 * Layout: left sidebar (1/3) with hero + module cards + stats + features + ship banner,
 * right side (2/3) with REAL data from the database (loaded in app/page.tsx
 * by lib/homeDashboard.ts):
 *  - one card per module: total, this month, drafts
 *  - Attention Required: open drafts + work permits not closed out
 *  - QHSE activity trend, last 6 months
 *  - Recent QHSE activity: the latest 8 changes, each a link
 *
 * Members (vessels) only see their own records — same rules as the module dashboards.
 */

import { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from "recharts";

import type { HomeDashboardData } from "@/lib/homeDashboard";

/** Trend line colours = the module button colours (Risk green, Observation amber, Safety light blue, Permits dark blue) */

/** Fixed values for the small stat boxes on the left (same as the landing page) */
const summaryStats = {
  fleetRiskVisibility: "360°",
  accessLevels: "3",
  shipsTracked: "∞",
};

/** Icon background per module — same colours as the module cards */
const MODULE_ICON_BG: Record<string, string> = {
  risk: "bg-[#E1F5EE] text-[#0F6E56]",
  observation: "bg-amber-100",
  safety: "bg-blue-100",
  permits: "bg-blue-900/10",
};

/** Colour of the number in Attention Required */
const TONE_COLOR: Record<string, string> = {
  critical: "text-red-600 dark:text-red-400",
  warning: "text-amber-600 dark:text-amber-400",
  info: "text-slate-700 dark:text-slate-200",
};

/** State badge colours used across the app */
const STATE_BADGE: Record<string, string> = {
  DRAFT: "bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400",
  COMPLETED: "bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400",
  CLOSED_OUT: "bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400",
  TEMPLATE: "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300",
};

/**
 * Date + time in the time zone of the DEVICE viewing the page
 * (a ship sees its own local time, the office sees Norway time).
 * Before the page is loaded in the browser we show UTC, so the server
 * and the browser draw the same text first (no hydration error).
 */
function formatDateTime(iso: string, local: boolean) {
  const text = new Date(iso).toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    ...(local ? {} : { timeZone: "UTC" }),
  });
  return local ? text : `${text} UTC`;
}

// ─── Module quick-access cards — 2x2 grid, matches client colors ──────────────
const moduleCards = [
  {
    icon: "🔒",
    title: "Access Fleet Risk Assessment Portal",
    href: "/dashboard",
    bg: "bg-[#0F6E56] hover:bg-[#085041]",
    text: "text-white",
  },
  {
    icon: "👁",
    title: "Access Fleet Observation Card Portal",
    href: "/observationdashboard",
    bg: "bg-amber-400 hover:bg-amber-500",
    text: "text-amber-800",
  },
  {
    icon: "📋",
    title: "Access Safety Meetings / Toolbox Talks",
    href: "/safetymeetingsdashboard",
    bg: "bg-blue-400 hover:bg-blue-500",
    text: "text-blue-950",
  },
  {
    icon: "📝",
    title: "Access Work Permits Portal",
    href: "/workpermitsdashboard",
    bg: "bg-blue-900 hover:bg-blue-800",
    text: "text-white",
  },
];

export default function HomeDashboard({ data }: { data: HomeDashboardData }) {
  const { modules, attention, trend, recent } = data;

  /** true once the page runs in the browser → times switch to the device's time zone */
  const [local, setLocal] = useState(false);
  useEffect(() => setLocal(true), []);
  const attentionTotal = attention.reduce((sum, a) => sum + a.value, 0);

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 font-sans">
      <div className="max-w-425 mx-auto px-4 md:px-8 py-8">
        {/* ── Main grid — 1/3 sidebar + 2/3 charts ────────────────────── */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* ══════════════════════════════════════════════════════════
              LEFT COLUMN (1/3) — Hero, module cards, stats, features
              ══════════════════════════════════════════════════════════ */}
          <div className="lg:col-span-1 space-y-4">
            {/* Hero text */}
            <div>
              <p className="text-xs uppercase tracking-widest text-[#1D9E75] font-medium mb-2">
                Maritime Risk Management
              </p>
              <h1 className="text-3xl font-extrabold leading-tight tracking-tight text-slate-800 dark:text-white">
                Every voyage.
                <br />
                Every risk.
                <br />
                <span className="text-[#1D9E75] font-light italic">
                  Fully assessed.
                </span>
              </h1>
              <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400 mt-3">
                MarineGuard gives shipping companies a centralised platform to
                identify, track, and mitigate operational risks across their
                entire fleet.
              </p>
            </div>

            {/* Module cards — 2x2 grid */}
            <div className="grid grid-cols-2 gap-3">
              {moduleCards.map((m) => (
                <Link
                  key={m.href}
                  href={m.href}
                  className={`flex items-center justify-between gap-2 px-4 py-3 rounded-xl text-xs font-medium transition-colors ${m.bg} ${m.text}`}
                >
                  <div className="flex items-center gap-2">
                    <span className="text-lg">{m.icon}</span>
                    <span className="leading-tight">{m.title}</span>
                  </div>
                  <span className="text-base shrink-0">→</span>
                </Link>
              ))}
            </div>

            {/* Project Analytics link — goes to /analytics */}
            <Link
              href="/analytics"
              className="rounded-xl border border-emerald-100 dark:border-slate-800 bg-emerald-50 dark:bg-slate-900 p-4 flex items-center justify-between hover:bg-emerald-100 dark:hover:bg-slate-800 transition-colors"
            >
              <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400 flex items-center gap-2">
                📊 Project Analytics
              </span>
              <span className="text-emerald-600">→</span>
            </Link>

            {/* Summary stats */}
            <div className="grid grid-cols-3 gap-3">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 text-center">
                <p className="text-lg font-extrabold text-slate-800 dark:text-white">
                  {summaryStats.fleetRiskVisibility}
                </p>
                <p className="text-[10px] text-slate-400 mt-1">
                  Fleet risk visibility
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 text-center">
                <p className="text-lg font-extrabold text-slate-800 dark:text-white">
                  {summaryStats.accessLevels}
                </p>
                <p className="text-[10px] text-slate-400 mt-1">
                  Role-based access levels
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 text-center">
                <p className="text-lg font-extrabold text-slate-800 dark:text-white">
                  {summaryStats.shipsTracked}
                </p>
                <p className="text-[10px] text-slate-400 mt-1">
                  Ships & voyages tracked
                </p>
              </div>
            </div>

            {/* Feature mini cards */}
            <div className="space-y-2">
              {[
                {
                  icon: "🚢",
                  title: "Fleet management",
                  desc: "Track risks across every vessel and real-time status updates.",
                },
                {
                  icon: "🔍",
                  title: "Advanced filtering",
                  desc: "Filter by date, severity, ship, route and more. Find exactly what you need.",
                },
                {
                  icon: "🛡️",
                  title: "Role-based access",
                  desc: "Admins create, managers edit, members view. Every user sees exactly what they need.",
                },
              ].map((f) => (
                <div
                  key={f.title}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 flex items-start gap-3"
                >
                  <span className="text-lg">{f.icon}</span>
                  <div>
                    <p className="text-xs font-bold text-slate-700 dark:text-slate-200">
                      {f.title}
                    </p>
                    <p className="text-[10px] text-slate-400 leading-relaxed">
                      {f.desc}
                    </p>
                  </div>
                </div>
              ))}
            </div>

            {/* ── Mission/Vision banner with ship background ──────────────────── */}
            <div className="relative rounded-xl overflow-hidden min-h-105">
              {/* Background image */}
              <Image
                src="/assets/images/ships.jpg"
                alt="Marine survey vessels"
                fill
                className="object-cover"
              />
              {/* Dark overlay for text readability */}
              <div className="absolute inset-0 bg-[#0a1f2e]/65" />

              {/* Content */}
              <div className="relative z-10 p-5 flex flex-col h-full ">
                <div className="flex flex-row items-center gap-6 mb-6 p-4 pl-24">
                  {/* Shield icon */}
                  <div className="w-10 h-10 rounded-full border-2 border-emerald-400 flex items-center justify-center mb-4">
                    <span className="text-emerald-400 text-lg">🛡️</span>
                  </div>
                  <div>
                    {/* Headline */}
                    <h3 className="text-white font-bold text-lg leading-snug mb-2 uppercase">
                      Safe Operations.
                      <br />
                      Safe People. Safe Environment.
                    </h3>
                    <p className="text-emerald-100 text-xs leading-relaxed mb-6">
                      Every task planned. Every risk assessed.
                      <br />
                      Everyone home safe.
                    </p>
                  </div>
                </div>

                {/* Mission / Vision / Commitment — stacked for narrow sidebar */}
                <div className="space-y-4 md:grid md:grid-cols-3 md:gap-4">
                  <div className="pt-3 border-r p-4">
                    <p className="text-emerald-300 text-[10px] font-bold uppercase tracking-wide mb-1">
                      Our Mission
                    </p>
                    <p className="text-emerald-50 text-[11px] leading-relaxed">
                      To deliver safe, efficient and reliable survey operations
                      that create value for our clients while protecting people,
                      assets and the marine environment.
                    </p>
                  </div>

                  <div className="pt-3 border-r p-4">
                    <p className="text-emerald-300 text-[10px] font-bold uppercase tracking-wide mb-1">
                      Our Vision
                    </p>
                    <p className="text-emerald-50 text-[11px] leading-relaxed">
                      To be a global leader in marine survey and data solutions,
                      recognised for excellence, innovation and integrity in
                      everything we do.
                    </p>
                  </div>

                  <div className="pt-3 p-4">
                    <p className="text-emerald-300 text-[10px] font-bold uppercase tracking-wide mb-1">
                      Our Commitment
                    </p>
                    <p className="text-emerald-50 text-[11px] leading-relaxed">
                      Zero harm to people. Zero harm to the environment.
                      Excellence in execution. Trust in our results.
                    </p>
                  </div>
                </div>

                {/* Footer tagline */}
                <div className="pt-3 mt-4 text-center">
                  <p className="text-emerald-300 text-[10px] font-bold uppercase tracking-wide flex items-center justify-center gap-1.5 mb-1">
                    🛡️ Project Successfully
                  </p>
                  <p className="text-emerald-100/80 text-[10px] leading-relaxed">
                    Through planning, competence and teamwork we deliver safe
                    operations and accurate results — every time, everywhere.
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* ══════════════════════════════════════════════════════════
              RIGHT COLUMN (2/3) — real data from the database
              ══════════════════════════════════════════════════════════ */}
          <div className="lg:col-span-2 space-y-6">
            {/* ── Module cards: total, this month, drafts ──────────────── */}
            <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
              {modules.map((m) => (
                <Link
                  key={m.key}
                  href={m.href}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm p-4 hover:shadow-md transition-shadow"
                >
                  <div
                    className={`w-8 h-8 rounded-lg flex items-center justify-center text-sm mb-3 ${MODULE_ICON_BG[m.key]}`}
                  >
                    {m.icon}
                  </div>
                  <p className="text-[10px] uppercase tracking-wide text-slate-500 dark:text-slate-400 font-medium mb-1">
                    {m.label}
                  </p>
                  <p className="text-2xl font-extrabold text-slate-800 dark:text-white">
                    {m.total}
                  </p>
                  <p className="text-[11px] mt-1 text-emerald-600 dark:text-emerald-400">
                    +{m.thisMonth} this month
                  </p>
                  <p className="text-[11px] text-slate-400">
                    {m.drafts} {m.drafts === 1 ? "draft" : "drafts"} open
                  </p>
                  {m.key === "risk" && (
                    <p className="text-[10px] italic text-slate-400">
                      real assessments only, no templates
                    </p>
                  )}
                </Link>
              ))}
            </div>

            {/* ── Activity trend + Attention Required ─────────────────── */}
            <div className="grid grid-cols-1 xl:grid-cols-[1fr_300px] gap-6">
              {/* Activity trend */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm p-5">
                <p className="text-sm font-bold text-slate-700 dark:text-white mb-4">
                  QHSE Activity Trend{" "}
                  <span className="text-slate-400 font-normal text-xs">
                    (Last 6 Months · real records only, no templates)
                  </span>
                </p>
                <ResponsiveContainer width="100%" height={260}>
                  <LineChart data={trend}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Line
                      type="monotone"
                      dataKey="riskAssessments"
                      name="Risk Assessments"
                      stroke="#0F6E56"
                      strokeWidth={2}
                      dot={{ r: 3 }}
                    />
                    <Line
                      type="monotone"
                      dataKey="observationCards"
                      name="Observation Cards"
                      stroke="#f59e0b"
                      strokeWidth={2}
                      dot={{ r: 3 }}
                    />
                    <Line
                      type="monotone"
                      dataKey="safetyMeetings"
                      name="Safety Meetings"
                      stroke="#60a5fa"
                      strokeWidth={2}
                      dot={{ r: 3 }}
                    />
                    <Line
                      type="monotone"
                      dataKey="workPermits"
                      name="Work Permits"
                      stroke="#1e3a8a"
                      strokeWidth={2}
                      dot={{ r: 3 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
                <Link
                  href="/analytics"
                  className="inline-block text-xs text-blue-500 hover:underline mt-3"
                >
                  Open Project Analytics →
                </Link>
              </div>

              {/* Attention Required */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm p-5">
                <p className="text-sm font-bold text-slate-700 dark:text-white mb-4">
                  Attention Required
                </p>
                {attentionTotal === 0 ? (
                  <p className="text-xs text-slate-400 py-6 text-center">
                    ✅ Nothing waiting. All records are completed.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {attention
                      .filter((a) => a.value > 0)
                      .map((a) => (
                        <Link
                          key={a.label}
                          href={a.href}
                          className="flex items-center justify-between gap-3 rounded-lg -mx-2 px-2 py-1 hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          <div>
                            <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
                              {a.label}
                            </p>
                            <p className="text-[10px] text-slate-400">{a.sub}</p>
                          </div>
                          <span className={`text-sm font-bold ${TONE_COLOR[a.tone]}`}>
                            {a.value}
                          </span>
                        </Link>
                      ))}
                  </div>
                )}
              </div>
            </div>

            {/* ── Recent QHSE Activity — latest changes, each a link ───── */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm p-5">
              <div className="flex items-center justify-between gap-3 flex-wrap mb-4">
                <p className="text-sm font-bold text-slate-700 dark:text-white">
                  Recent QHSE Activity{" "}
                  <span className="text-slate-400 font-normal text-xs">
                    (Last 8 changes, all modules)
                  </span>
                </p>
                <Link
                  href="/activitylog"
                  className="text-xs px-3 py-1.5 rounded-lg bg-slate-800 text-white hover:bg-slate-700 dark:bg-slate-700 dark:hover:bg-slate-600 transition-colors font-medium whitespace-nowrap"
                >
                  📜 View full history log →
                </Link>
              </div>
              {recent.length === 0 ? (
                <p className="text-xs text-slate-400 py-6 text-center">
                  No records yet.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="text-left text-slate-400 border-b border-slate-100 dark:border-slate-800">
                        <th className="py-2 pr-3 font-medium">Last change</th>
                        <th className="py-2 pr-3 font-medium">Module</th>
                        <th className="py-2 pr-3 font-medium">Record</th>
                        <th className="py-2 pr-3 font-medium">Vessel</th>
                        <th className="py-2 font-medium">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {recent.map((a) => (
                        <tr
                          key={a.id}
                          className="border-b border-slate-50 dark:border-slate-800/50"
                        >
                          <td className="py-2 pr-3 text-slate-500 whitespace-nowrap">
                            <time dateTime={a.date}>{formatDateTime(a.date, local)}</time>
                          </td>
                          <td className="py-2 pr-3 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                            {a.module}
                          </td>
                          <td className="py-2 pr-3 max-w-72 truncate">
                            <Link
                              href={a.href}
                              title={a.title}
                              className="text-blue-600 dark:text-blue-400 hover:underline"
                            >
                              {a.title}
                            </Link>
                          </td>
                          <td className="py-2 pr-3 text-slate-500 whitespace-nowrap">
                            {a.vessel ?? "—"}
                          </td>
                          <td className="py-2">
                            <span
                              className={`text-[10px] px-2 py-0.5 rounded-full font-medium whitespace-nowrap ${STATE_BADGE[a.state] ?? STATE_BADGE.TEMPLATE}`}
                            >
                              {a.state === "CLOSED_OUT" ? "CLOSED-OUT" : a.state}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* ── Footer ────────────────────────────────────────────────────── */}
        <div className="flex items-center justify-between flex-wrap gap-2 text-[10px] text-slate-400 pt-6 mt-6 border-t border-slate-100 dark:border-slate-800">
          <span>🔄 Live data from the database</span>
          <span>All times shown in your device&apos;s local time</span>
          <span>
            © 2026 MMI-QHSE Management System | Version 2.5.0 | ISM Compliant
          </span>
        </div>
      </div>
    </div>
  );
}