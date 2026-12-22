import prisma from "@/lib/prisma"

/**
 * activityLog — writes one row to the Activity Log (page: /activitylog)
 *
 * Location: lib/activityLog.ts
 *
 * Called by the server actions AFTER a create / save / complete / delete worked.
 * It never throws: if writing the log fails, the user's action still succeeds
 * (the error only goes to the server log).
 *
 * The user's name and the record's name are copied in, so the history stays
 * readable even after the record is deleted.
 */

export type ActivityModuleKey = "RISK" | "OBSERVATION" | "SAFETY_MEETING" | "WORK_PERMIT"

export type ActivityActionKey =
  | "CREATED"
  | "DRAFT_CREATED"
  | "DRAFT_SAVED"
  | "COMPLETED"
  | "ISSUED"
  | "CLOSED_OUT"
  | "UPLOADED"
  | "EDITED"
  | "DELETED"

export type ActivityEntry = {
  user: { id: string; name: string | null; email: string }
  module: ActivityModuleKey
  action: ActivityActionKey
  /** e.g. "Risk Assessment", "Risk Template", "Toolbox Talk Card" */
  recordType: string
  recordId: string
  /** e.g. the risk ref, observation title or permit number + name */
  recordLabel: string
}

export async function logActivity(entry: ActivityEntry) {
  try {
    await prisma.activityLog.create({
      data: {
        userId: entry.user.id,
        userName: entry.user.name ?? entry.user.email,
        module: entry.module,
        action: entry.action,
        recordType: entry.recordType,
        recordId: entry.recordId,
        recordLabel: entry.recordLabel.slice(0, 300),
      },
    })
  } catch (error) {
    console.error("logActivity error:", error)
  }
}

/** Labels shown on the page */
export const ACTION_LABEL: Record<ActivityActionKey, string> = {
  CREATED: "Created",
  DRAFT_CREATED: "Draft created",
  DRAFT_SAVED: "Draft saved",
  COMPLETED: "Completed",
  ISSUED: "Issued",
  CLOSED_OUT: "Closed out",
  UPLOADED: "Uploaded (PDF)",
  EDITED: "Edited",
  DELETED: "Deleted",
}

export const MODULE_LABEL: Record<ActivityModuleKey, string> = {
  RISK: "Risk Assessment",
  OBSERVATION: "Observation Cards",
  SAFETY_MEETING: "Safety Meetings",
  WORK_PERMIT: "Work Permits",
}