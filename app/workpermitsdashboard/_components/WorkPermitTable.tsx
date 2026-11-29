"use client"

/**
 * WorkPermitTable — Work Permits dashboard table (all types, form + uploaded)
 *
 * Same look as RiskTable / ObservationTable / SafetyMeetingTable:
 *  - Filters in their own card ("FILTERS" title, Reset filters button)
 *  - Table in its own card, full width, alternating row colours, ghost action buttons
 *
 *  - Filters: search, project/voyage, type, source, vessel, state, issue date range
 *    (Project / Voyage = filter only, no column — same as ObservationTable)
 *  - Actions:
 *      Uploaded (MANUAL) → 👁 open the PDF · 📄 download the PDF
 *      Form-created      → 👁 view · ✏️ edit (DRAFT) · 📄 PDF (not DRAFT)
 *  - Downloads use <a> (not <Link>) so they work on the first click
 */

import { useMemo, useState } from "react"
import Link from "next/link"
import {
  ALL_PERMIT_TYPE_OPTIONS,
  PERMIT_TYPE_LABEL,
  SOURCE_LABEL,
  SOURCE_STYLE,
  STATE_LABEL,
  STATE_STYLE,
  WORK_PERMITS_BASE,
  type PermitSource,
  type PermitState,
  type PermitType,
} from "./permitTypes"

export type WorkPermitRow = {
  id: string
  permitNo: string
  type: PermitType
  source: PermitSource
  state: PermitState
  name: string
  issueDate: Date
  vessel: string
  projectVoyage: string | null
  pdfUrl: string | null
}

const STATES: PermitState[] = ["DRAFT", "COMPLETED", "CLOSED_OUT"]
const SOURCES: PermitSource[] = ["FORM", "MANUAL"]

/** Fixed time zone so server and browser render the same text (no hydration mismatch) */
function formatDate(d: Date) {
  return new Date(d).toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Europe/Oslo",
  })
}

/** "YYYY-MM-DD" in Oslo time, for comparing with <input type="date"> values */
function toDateKey(d: Date) {
  return new Date(d).toLocaleDateString("sv-SE", { timeZone: "Europe/Oslo" })
}

/** Vercel Blob: adding ?download=1 makes the browser download instead of open */
function downloadUrl(url: string) {
  return `${url}${url.includes("?") ? "&" : "?"}download=1`
}

// ─── Shared Tailwind classes (same pattern as the other tables, blue theme) ──
const inputClass =
  "px-3 py-2 rounded-lg border border-blue-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-700 dark:text-slate-200 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-400 transition-colors"

const selectClass =
  "px-3 py-2 rounded-lg border border-blue-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-400 transition-colors"

const labelClass = "block text-[10px] font-medium text-blue-600 dark:text-blue-400 mb-1"

/** Ghost action button — same size / look as the other tables' action buttons */
const actionCls =
  "inline-flex items-center justify-center h-8 px-2 rounded-md text-sm text-slate-400 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"

export default function WorkPermitTable({ permits }: { permits: WorkPermitRow[] }) {
  const [search, setSearch] = useState("")
  const [projectVoyage, setProjectVoyage] = useState("")
  const [type, setType] = useState("")
  const [source, setSource] = useState("")
  const [vessel, setVessel] = useState("")
  const [state, setState] = useState("")
  const [dateFrom, setDateFrom] = useState("")
  const [dateTo, setDateTo] = useState("")

  /** Vessel options built from the data */
  const vessels = useMemo(
    () => Array.from(new Set(permits.map((p) => p.vessel))).sort(),
    [permits]
  )

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    const pv = projectVoyage.trim().toLowerCase()
    return permits.filter((p) => {
      if (q && !`${p.permitNo} ${p.name}`.toLowerCase().includes(q)) return false
      if (pv && !(p.projectVoyage ?? "").toLowerCase().includes(pv)) return false
      if (type && p.type !== type) return false
      if (source && p.source !== source) return false
      if (vessel && p.vessel !== vessel) return false
      if (state && p.state !== state) return false
      const day = toDateKey(p.issueDate)
      if (dateFrom && day < dateFrom) return false
      if (dateTo && day > dateTo) return false
      return true
    })
  }, [permits, search, projectVoyage, type, source, vessel, state, dateFrom, dateTo])

  function clearFilters() {
    setSearch("")
    setProjectVoyage("")
    setType("")
    setSource("")
    setVessel("")
    setState("")
    setDateFrom("")
    setDateTo("")
  }

  return (
    <>
      {/* ── Filters Panel ─────────────────────────────────────────────── */}
      <div className="rounded-xl border border-blue-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm p-5 mb-6">
        <div className="flex items-center justify-between mb-4">
          <p className="text-xs font-semibold text-blue-600 dark:text-blue-400 uppercase tracking-widest">
            Filters
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Displaying {filtered.length} of {permits.length} permits
          </p>
        </div>

        {/* Row 1 — search + main filters */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-3">
          <input
            type="text"
            placeholder="Permit no / Name"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className={inputClass}
            aria-label="Search permits"
          />
          <input
            type="text"
            placeholder="Project / Voyage"
            value={projectVoyage}
            onChange={(e) => setProjectVoyage(e.target.value)}
            className={inputClass}
            aria-label="Filter by project or voyage"
          />
          <select value={type} onChange={(e) => setType(e.target.value)} className={selectClass} aria-label="Filter by type">
            <option value="">All Types</option>
            {ALL_PERMIT_TYPE_OPTIONS.map((t) => (
              <option key={t.type} value={t.type}>{t.label}</option>
            ))}
          </select>
          <select value={source} onChange={(e) => setSource(e.target.value)} className={selectClass} aria-label="Filter by source">
            <option value="">Form + Uploaded</option>
            {SOURCES.map((s) => (
              <option key={s} value={s}>{SOURCE_LABEL[s]}</option>
            ))}
          </select>
        </div>

        {/* Row 2 — vessel, state, issue date range */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4 items-end">
          <select value={vessel} onChange={(e) => setVessel(e.target.value)} className={selectClass} aria-label="Filter by vessel">
            <option value="">All Vessels</option>
            {vessels.map((v) => (
              <option key={v} value={v}>{v}</option>
            ))}
          </select>
          <select value={state} onChange={(e) => setState(e.target.value)} className={selectClass} aria-label="Filter by state">
            <option value="">All States</option>
            {STATES.map((s) => (
              <option key={s} value={s}>{STATE_LABEL[s]}</option>
            ))}
          </select>
          <div>
            <label className={labelClass} htmlFor="wp-date-from">Issued From</label>
            <input
              id="wp-date-from"
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className={`${inputClass} w-full`}
            />
          </div>
          <div>
            <label className={labelClass} htmlFor="wp-date-to">Issued To</label>
            <input
              id="wp-date-to"
              type="date"
              value={dateTo}
              min={dateFrom || undefined}
              onChange={(e) => setDateTo(e.target.value)}
              className={`${inputClass} w-full`}
            />
          </div>
        </div>

        <button
          type="button"
          onClick={clearFilters}
          className="text-xs px-4 py-2 rounded-lg border border-blue-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:bg-blue-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
        >
          Reset filters
        </button>
      </div>

      {/* ── Work Permit Table ─────────────────────────────────────────── */}
      <div className="rounded-xl overflow-hidden border border-blue-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-blue-900 border-b border-blue-950">
              <tr>
                {["Permit No", "Name", "Type", "Source", "Vessel", "Issue Date", "State", "Actions"].map((h) => (
                  <th
                    key={h}
                    className="text-left px-4 py-3 font-semibold text-white text-xs uppercase tracking-wide whitespace-nowrap"
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>

            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-slate-400 text-sm">
                    {permits.length === 0
                      ? "No permits yet. Create one with the buttons above, or upload a PDF."
                      : "No permits found matching your filters."}
                  </td>
                </tr>
              ) : (
                filtered.map((p, index) => (
                  <tr
                    key={p.id}
                    className={`border-b border-blue-50 dark:border-slate-800 hover:bg-blue-50 dark:hover:bg-slate-800/60 transition-colors ${
                      index % 2 === 0 ? "bg-white dark:bg-slate-900" : "bg-blue-50/30 dark:bg-slate-900/50"
                    }`}
                  >
                    {/* Permit No — clickable, like Ref / Title in the other tables */}
                    <td className="px-4 py-3 font-medium whitespace-nowrap">
                      {p.source === "MANUAL" ? (
                        p.pdfUrl ? (
                          <a
                            href={p.pdfUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-blue-600 dark:text-blue-400 hover:underline"
                          >
                            {p.permitNo}
                          </a>
                        ) : (
                          <span className="text-slate-700 dark:text-slate-300">{p.permitNo}</span>
                        )
                      ) : (
                        <Link
                          href={`${WORK_PERMITS_BASE}/${p.id}`}
                          className="text-blue-600 dark:text-blue-400 hover:underline"
                        >
                          {p.permitNo}
                        </Link>
                      )}
                    </td>

                    <td className="px-4 py-3 text-slate-600 dark:text-slate-300 max-w-62.5 truncate" title={p.name}>
                      {p.name}
                    </td>

                    <td className="px-4 py-3 whitespace-nowrap text-slate-700 dark:text-slate-300">
                      {PERMIT_TYPE_LABEL[p.type]}
                    </td>

                    <td className="px-4 py-3">
                      <span className={`text-xs px-2 py-1 rounded-full font-medium whitespace-nowrap ${SOURCE_STYLE[p.source]}`}>
                        {SOURCE_LABEL[p.source]}
                      </span>
                    </td>

                    <td className="px-4 py-3 whitespace-nowrap text-slate-600 dark:text-slate-300">{p.vessel}</td>

                    <td className="px-4 py-3 whitespace-nowrap text-slate-600 dark:text-slate-400">{formatDate(p.issueDate)}</td>

                    {/* State badge */}
                    <td className="px-4 py-3">
                      <span className={`text-xs px-2 py-1 rounded-full font-medium whitespace-nowrap ${STATE_STYLE[p.state]}`}>
                        {STATE_LABEL[p.state]}
                      </span>
                    </td>

                    {/* ── Action buttons ─────────────────────────────── */}
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1">
                        {p.source === "MANUAL" ? (
                          p.pdfUrl && (
                            <>
                              {/* Open the uploaded PDF in a new tab */}
                              <a
                                href={p.pdfUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                title="Open PDF"
                                aria-label={`Open PDF of ${p.permitNo}`}
                                className={actionCls}
                              >
                                👁
                              </a>
                              {/* Download the uploaded PDF */}
                              <a
                                href={downloadUrl(p.pdfUrl)}
                                title="Download PDF"
                                aria-label={`Download PDF of ${p.permitNo}`}
                                className={actionCls}
                              >
                                📝
                              </a>
                            </>
                          )
                        ) : (
                          <>
                            {/* View — all states */}
                            <Link href={`${WORK_PERMITS_BASE}/${p.id}`} title="View" aria-label={`View ${p.permitNo}`} className={actionCls}>
                              👁
                            </Link>

                            {/* Edit — DRAFT only */}
                            {p.state === "DRAFT" && (
                              <Link href={`${WORK_PERMITS_BASE}/${p.id}/edit`} title="Edit Draft" aria-label={`Edit ${p.permitNo}`} className={actionCls}>
                                ✏️
                              </Link>
                            )}

                            {/* PDF — everything except DRAFT (<a>: file download) */}
                            {p.state !== "DRAFT" && (
                              <a href={`${WORK_PERMITS_BASE}/${p.id}/pdf`} title="Download PDF" aria-label={`Download PDF ${p.permitNo}`} className={actionCls}>
                                📝
                              </a>
                            )}
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </>
  )
}