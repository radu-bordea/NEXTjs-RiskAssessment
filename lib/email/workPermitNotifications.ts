import { resend } from "@/lib/resend"
import prisma from "@/lib/prisma"
import { PERMIT_TYPE_LABEL, STATE_LABEL } from "@/app/workpermitsdashboard/_components/permitTypes"

/**
 * workPermitNotifications — emails when a Work Permit is issued or closed out
 *
 * Location: lib/email/workPermitNotifications.ts
 *
 * Same rules as sendObservationNotification:
 *  - ADMIN + MANAGER → notified, for every vessel
 *  - MEMBER (vessel) → NO notifications
 *  - Each recipient gets their OWN email (batch send) → addresses stay private
 *  - Never throws: an email failure must not break saving the permit
 *
 * When (client rule): Issue Permit and Close-out. No emails for drafts
 * or Admin corrections that do not change the state.
 */

/** Escapes user-typed text before putting it into the email HTML */
const escapeHtml = (text: string) =>
  text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")

/** Resend accepts max 100 emails per batch call */
const BATCH_SIZE = 100

const BLUE = "#1e3a8a"

export type WorkPermitEmailAction =
  | "Permit Issued"
  | "Permit Issued and Closed Out"
  | "Permit Closed Out"
  | "Permit Uploaded (PDF)"

export async function sendWorkPermitNotification({
  action,
  permit,
  actorName,
}: {
  action: WorkPermitEmailAction
  permit: {
    id: string
    permitNo: string
    type: keyof typeof PERMIT_TYPE_LABEL
    name: string
    vessel: string
    state: keyof typeof STATE_LABEL
  }
  actorName: string
}) {
  try {
    // Only Admins + Managers — Members (vessels) get no emails
    const recipients = await prisma.user.findMany({
      where: { role: { in: ["ADMIN", "MANAGER"] } },
      select: { email: true },
    })

    // Remove duplicates / empty values, just in case
    const emails: string[] = Array.from(new Set(recipients.map((r) => r.email).filter(Boolean)))
    if (emails.length === 0) return

    const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "https://marineqhse.com"
    const permitUrl = `${appUrl}/workpermitsdashboard/${permit.id}`
    const typeLabel = PERMIT_TYPE_LABEL[permit.type] ?? permit.type
    const stateLabel = STATE_LABEL[permit.state] ?? permit.state

    const row = (label: string, value: string) => `
            <tr>
              <td style="padding:6px 0;color:#94a3b8;font-size:13px;width:110px;">${label}</td>
              <td style="padding:6px 0;">${value}</td>
            </tr>`

    const subject = `[Work Permit] ${action} — ${permit.permitNo} · ${permit.vessel}`
    const html = `
        <div style="font-family:sans-serif;max-width:500px;margin:0 auto;">
          <h2 style="color:${BLUE};margin-bottom:4px;">${escapeHtml(permit.permitNo)}</h2>
          <p style="color:#64748b;margin-top:0;">${escapeHtml(typeLabel)}</p>
          <p style="color:#334155;">${escapeHtml(permit.name.slice(0, 200))}</p>

          <table style="width:100%;margin:16px 0;border-collapse:collapse;">
            ${row("Action", `<strong>${escapeHtml(action)}</strong>`)}
            ${row("Vessel", escapeHtml(permit.vessel))}
            ${row("By", escapeHtml(actorName))}
            ${row("State", escapeHtml(stateLabel))}
            ${row("Date", new Date().toLocaleDateString("en-GB", { timeZone: "Europe/Oslo" }))}
          </table>

          <a href="${permitUrl}" style="display:inline-block;background:${BLUE};color:white;padding:10px 20px;border-radius:8px;text-decoration:none;font-size:14px;">View Work Permit</a>
        </div>
      `

    // One email per recipient → addresses stay private
    for (let i = 0; i < emails.length; i += BATCH_SIZE) {
      const chunk = emails.slice(i, i + BATCH_SIZE)
      const { error } = await resend.batch.send(
        chunk.map((to) => ({
          from: "MarineGuard Notifications <notifications@marineqhse.com>",
          to: [to],
          subject,
          html,
        }))
      )
      // Resend returns API errors instead of throwing them, so check explicitly
      if (error) console.error("sendWorkPermitNotification Resend error:", error)
    }
  } catch (error) {
    console.error("sendWorkPermitNotification error:", error)
  }
}

/**
 * Which email (if any) a state change should send.
 * previous = null for a new permit.
 */
export function emailActionFor(
  previous: "DRAFT" | "COMPLETED" | "CLOSED_OUT" | null,
  next: "DRAFT" | "COMPLETED" | "CLOSED_OUT"
): WorkPermitEmailAction | null {
  if (next === "DRAFT") return null
  const wasIssued = previous === "COMPLETED" || previous === "CLOSED_OUT"
  if (!wasIssued) return next === "CLOSED_OUT" ? "Permit Issued and Closed Out" : "Permit Issued"
  if (previous === "COMPLETED" && next === "CLOSED_OUT") return "Permit Closed Out"
  return null // Admin correction without a state change → no email
}