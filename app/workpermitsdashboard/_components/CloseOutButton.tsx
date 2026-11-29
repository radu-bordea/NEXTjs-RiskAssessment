"use client"

/**
 * CloseOutButton — ✅ Close out an issued permit (view page)
 *
 * Location: app/workpermitsdashboard/_components/CloseOutButton.tsx
 *
 * Opens a small dialog with the same close-out statement as the paper form,
 * the officer's name and the date & time (defaults to now).
 * Anyone who can see the permit can close it out (client rule).
 */

import { useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { closeOutWorkPermit } from "@/app/actions/workPermitCloseOut.actions"
import { Field, inputCls, toInputValue } from "./permitFormUI"
import type { PermitType } from "./permitTypes"

/** Statement + officer label from each paper form's close-out section */
const CLOSE_OUT_TEXT: Record<Exclude<PermitType, "OTHER">, { statement: string; officerLabel: string }> = {
  HOT_WORK: {
    statement:
      "The work has been completed and all persons under my supervision, materials and equipment have been withdrawn.",
    officerLabel: "Authorized officer in charge",
  },
  CONFINED_SPACE: {
    statement:
      "Job has been completed and the space has been secured against entry, while the officer of the watch has been duly informed. All personnel who worked in the space are safe outside the space.",
    officerLabel: "Responsible officer in charge",
  },
  WORKING_ALOFT: {
    statement:
      "This work aloft or overside has been completed, and all persons under my supervision, materials and equipment have been withdrawn.",
    officerLabel: "Responsible officer for work aloft / overside",
  },
}

export default function CloseOutButton({
  permitId,
  permitNo,
  type,
}: {
  permitId: string
  permitNo: string
  type: PermitType
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [confirmed, setConfirmed] = useState(false)
  const [officer, setOfficer] = useState("")
  const [at, setAt] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const nameRef = useRef<HTMLInputElement>(null)

  // Esc closes the dialog
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !saving && setOpen(false)
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [open, saving])

  if (type === "OTHER") return null
  const text = CLOSE_OUT_TEXT[type]

  function openDialog() {
    setConfirmed(false)
    setOfficer("")
    setAt(toInputValue(new Date())) // now, in the vessel's local time
    setError(null)
    setOpen(true)
    setTimeout(() => nameRef.current?.focus(), 0)
  }

  async function submit() {
    if (!confirmed) return setError("Tick the close-out statement")
    if (!officer.trim()) return setError(`Enter the ${text.officerLabel.toLowerCase()}`)
    if (!at) return setError("Enter the close-out date & time")

    setSaving(true)
    setError(null)
    try {
      const d = new Date(at)
      const result = await closeOutWorkPermit(permitId, {
        confirmed: true,
        officer,
        at,
        atIso: Number.isNaN(d.getTime()) ? null : d.toISOString(),
      })
      if (!result.success) {
        setError(result.error)
        return
      }
      toast.success(`${result.permitNo} closed out`)
      setOpen(false)
      router.refresh()
    } catch (e) {
      console.error("close out:", e)
      setError("Could not close out the permit. Check your connection and try again.")
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={openDialog}
        className="inline-flex items-center gap-1 rounded-md bg-emerald-700 hover:bg-emerald-800 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
      >
        ✅ Close out
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          onClick={() => !saving && setOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="close-out-title"
            className="w-full max-w-lg rounded-xl bg-white dark:bg-slate-900 shadow-xl p-5"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id="close-out-title" className="text-lg font-bold text-blue-900 dark:text-blue-400">
              Close out {permitNo}
            </h2>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              After close-out the permit is locked. Admin and Manager are notified by email.
            </p>

            <label className="mt-4 flex items-start gap-3 cursor-pointer rounded-lg border border-emerald-200 dark:border-emerald-900/50 bg-emerald-50/50 dark:bg-emerald-950/20 p-3">
              <input
                type="checkbox"
                className="mt-1 h-4 w-4 accent-emerald-700"
                checked={confirmed}
                onChange={(e) => setConfirmed(e.target.checked)}
                disabled={saving}
              />
              <span className="text-sm text-slate-700 dark:text-slate-300">{text.statement}</span>
            </label>

            <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field label={text.officerLabel} required>
                <input
                  ref={nameRef}
                  className={inputCls}
                  value={officer}
                  onChange={(e) => setOfficer(e.target.value)}
                  placeholder="Full name"
                  disabled={saving}
                />
              </Field>
              <Field label="Close-out date & time" required>
                <input
                  type="datetime-local"
                  className={inputCls}
                  value={at}
                  onChange={(e) => setAt(e.target.value)}
                  disabled={saving}
                />
              </Field>
            </div>

            {error && (
              <p role="alert" className="mt-3 text-sm font-medium text-red-600 dark:text-red-400">
                {error}
              </p>
            )}

            <div className="mt-5 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setOpen(false)}
                disabled={saving}
                className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={submit}
                disabled={saving}
                className="px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-sm font-semibold text-white cursor-pointer disabled:opacity-50"
              >
                {saving ? "Closing out…" : "✅ Close out permit"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}