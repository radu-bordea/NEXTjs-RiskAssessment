"use server"

import { auth } from "@clerk/nextjs/server"
import { redirect } from "next/navigation"
import { revalidatePath } from "next/cache"
import { z } from "zod"
import prisma from "@/lib/prisma"
import { logActivity } from "@/lib/activityLog"
import { canAccessRecord } from "@/lib/recordAccess"
import { sendWorkPermitNotification } from "@/lib/email/workPermitNotifications"
import type { JsonObject } from "@/lib/workPermitForm"

/**
 * closeOutWorkPermit — ✅ Close out an issued (COMPLETED) form permit
 *
 * Location: app/actions/workPermitCloseOut.actions.ts
 *
 * Who (client rule): ANYONE who can see the permit
 *   → a vessel its own permits, Admin / Manager any permit.
 *
 * Fills the close-out section of that permit's own form, so the view page
 * and the PDF show it exactly as if it was ticked in the form:
 *   Hot Work        → section 10: closeOutConfirmed / closeOutOfficer / closeOutAt
 *   Confined Space  → section 12: completionConfirmed / completionOfficer / completionAt
 *   Working Aloft   → section 3:  withdrawnConfirmed / completionOfficerName / completedAt
 * Then: state CLOSED_OUT + who / when, and an email to Admin + Manager.
 */

const CLOSE_OUT_FIELDS = {
  HOT_WORK: { confirmed: "closeOutConfirmed", officer: "closeOutOfficer", at: "closeOutAt" },
  CONFINED_SPACE: { confirmed: "completionConfirmed", officer: "completionOfficer", at: "completionAt" },
  WORKING_ALOFT: { confirmed: "withdrawnConfirmed", officer: "completionOfficerName", at: "completedAt" },
} as const

const closeOutSchema = z.object({
  confirmed: z.literal(true, { message: "Tick the close-out statement" }),
  officer: z.string().trim().min(1, "Enter the officer's name").max(200, "Name is too long"),
  /** As typed on the vessel: "2026-11-29T15:40" */
  at: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/, "Enter the close-out date & time"),
  /** The same moment as ISO, from the browser (knows the vessel's time zone) */
  atIso: z.string().nullable(),
})

/** The saved form answers as an object ({} if empty) */
function asObject(value: unknown): JsonObject {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as JsonObject) : {}
}

export type CloseOutInput = z.input<typeof closeOutSchema>

export async function closeOutWorkPermit(
  id: string,
  input: CloseOutInput
): Promise<{ success: true; permitNo: string } | { success: false; error: string }> {
  const { userId } = await auth()
  if (!userId) redirect("/sign-in")

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, role: true, name: true, email: true },
  })
  if (!user) return { success: false, error: "User not found" }

  const validated = closeOutSchema.safeParse(input)
  if (!validated.success) {
    return { success: false, error: validated.error.issues[0]?.message ?? "Validation failed" }
  }
  const v = validated.data

  const permit = await prisma.workPermit.findUnique({
    where: { id },
    select: {
      id: true,
      permitNo: true,
      type: true,
      source: true,
      state: true,
      name: true,
      vessel: true,
      details: true,
      createdById: true,
    },
  })

  // Same message for "missing" and "another vessel's permit"
  if (!permit || permit.source !== "FORM" || permit.type === "OTHER" || !canAccessRecord(user, permit)) {
    return { success: false, error: "Permit not found" }
  }
  if (permit.state === "DRAFT") return { success: false, error: "Issue the permit before closing it out" }
  if (permit.state === "CLOSED_OUT") return { success: false, error: `${permit.permitNo} is already closed out` }

  const details = asObject(permit.details)

  // Close-out cannot be before the permit started
  const validFrom = typeof details.validFrom === "string" ? details.validFrom : ""
  if (validFrom && v.at < validFrom) {
    return { success: false, error: "Close-out time cannot be before the permit's “Valid from” time" }
  }

  const keys = CLOSE_OUT_FIELDS[permit.type]
  const closedAt = v.atIso && !Number.isNaN(new Date(v.atIso).getTime()) ? new Date(v.atIso) : new Date()

  try {
    // Only if it is still COMPLETED — two people clicking at once can't close it twice
    const result = await prisma.workPermit.updateMany({
      where: { id, state: "COMPLETED" },
      data: {
        state: "CLOSED_OUT",
        closedOutAt: closedAt,
        closedOutById: user.id,
        details: {
          ...details,
          [keys.confirmed]: true,
          [keys.officer]: v.officer,
          [keys.at]: v.at,
        },
      },
    })
    if (result.count === 0) return { success: false, error: `${permit.permitNo} is already closed out` }

    await sendWorkPermitNotification({
      action: "Permit Closed Out",
      permit: { ...permit, type: permit.type, state: "CLOSED_OUT" },
      actorName: user.name ?? user.email,
    })

    await logActivity({
      user,
      module: "WORK_PERMIT",
      action: "CLOSED_OUT",
      recordType: "Work Permit",
      recordId: permit.id,
      recordLabel: `${permit.permitNo} · ${permit.name}`,
    })

    revalidatePath("/workpermitsdashboard")
    revalidatePath(`/workpermitsdashboard/${id}`)
    return { success: true, permitNo: permit.permitNo }
  } catch (error) {
    console.error("closeOutWorkPermit error:", error)
    return { success: false, error: "Failed to close out the permit. Please try again." }
  }
}