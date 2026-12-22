"use server";

import { auth } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";
import prisma from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import {
  riskSchema,
  RiskFormValues,
  riskDraftSchema,
} from "@/lib/validations/risk.schema";
import { sendRiskNotification } from "@/lib/email/riskNotifications";
import { canViewRisk, canChangeOwnRisk } from "@/lib/riskAccess";
import { logActivity } from "@/lib/activityLog";

export async function createRisk(data: RiskFormValues) {
  const { userId } = await auth();
  if (!userId) redirect("/sign-in");

  // Chek role - only ADMIN can create risk assessments
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user || user.role !== "ADMIN") {
    return { success: false, error: "Unauthorized" };
  }

  // Validate with Zod
  const validated = riskSchema.safeParse(data);
  if (!validated.success) {
    return {
      success: false,
      error: "validation failed",
      fields: validated.error.flatten().fieldErrors,
    };
  }

  const values = validated.data;

  try {
    const risk = await prisma.risk.create({
      data: {
        ref: values.ref,
        workActivity: values.workActivity,
        projectVoyage: values.projectVoyage?.trim() || null,
        initiator: values.initiator,
        initiationDate: values.initiationDate,
        reviewDate: values.reviewDate ?? null,
        vesselDepartment: values.vesselDepartment ?? null,
        fleet: values.fleet ?? null,
        raType: values.raType,
        libraryIndex: values.libraryIndex ?? null,
        libraryCategory: values.libraryCategory ?? null,
        defectRelated: values.defectRelated,
        initiatorComment: values.initiatorComment ?? null,
        alternativeWays: values.alternativeWays,
        alternativeWaysText: values.alternativeWaysText ?? null,
        state: "TEMPLATE",
        createdById: userId, // ⚠️ important fix
        approvedBy: values.approvedBy ?? null,
        masterOowDpo: values.masterOowDpo ?? null,
        personInCharge: values.personInCharge ?? null,
        authorizedTeamLeader: values.authorizedTeamLeader ?? null,
        equipmentOperator: values.equipmentOperator ?? null,
        attendeesWorkTeam: values.attendeesWorkTeam ?? null,
        emergencyResponse: values.emergencyResponse ?? null, // ← add this field

        assessmentRows: {
          create: values.assessmentRows.map((row, index) => ({
            hazard: row.hazard,
            impact: row.impact,
            existingControls: row.existingControls ?? "", // ⚠️ schema mismatch fix
            sct: row.sct ? String(row.sct) : null,
            c: row.c ?? null,
            f: row.f ?? null,
            // in assessmentRows.create map:
            rf: row.rf ?? null,
            rfColor: row.rfColor ?? null,
            order: index,
            responsiblePerson: row.responsiblePerson ?? null,

            additionalMeasures: {
              create: row.additionalMeasures.map((m, mIndex) => ({
                furtherAction: m.furtherAction ?? null,
                c: m.c ?? null,
                f: m.f ?? null,
                // in additionalMeasures.create map:
                rf: m.rf ?? null,
                rfColor: m.rfColor ?? null,
                order: mIndex,
              })),
            },
          })),
        },
      },
    });

    // Notify Admins + Managers (templates are created by Admin, so no vessel owns it)
    await sendRiskNotification({
      action: "Template Created",
      risk: {
        id: risk.id,
        ref: risk.ref,
        workActivity: risk.workActivity,
        state: risk.state,
      },
      ownerId: risk.createdById,
      actorName: user.name ?? user.email,
      actorId: userId,
    });

    await logActivity({
      user,
      module: "RISK",
      action: "CREATED",
      recordType: "Risk Template",
      recordId: risk.id,
      recordLabel: risk.ref,
    });

    return { success: true, id: risk.id };
  } catch (error) {
    console.error("createRisk error:", error);
    return { success: false, error: "failed to create risk assessment" };
  }
}

/**
 * getRiskById — one risk with all nested data
 *
 * Returns null when the risk doesn't exist OR the user may not see it
 * (MEMBER opening another vessel's draft/completed risk).
 */
export async function getRiskById(id: string) {
  const { userId } = await auth();

  if (!userId) redirect("/sign-in");

  if (!id) throw new Error("Risk ID missing");

  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) redirect("/sign-in");

  const risk = await prisma.risk.findUnique({
    where: { id },
    include: {
      assessmentRows: {
        include: {
          additionalMeasures: {
            orderBy: { order: "asc" },
          },
        },
        orderBy: { order: "asc" },
      },
      createdBy: true,
      stateUpdatedBy: true, // ← was missing, caused "—" in view
    },
  });

  if (!risk || !canViewRisk(user, risk)) return null;
  return risk;
}

/**
 * updateTemplate — Updates a TEMPLATE risk
 * Admin only — templates are master records
 */
export async function updateTemplate(id: string, data: RiskFormValues) {
  const { userId } = await auth();
  if (!userId) redirect("/sign-in");

  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user || user.role !== "ADMIN") {
    return { success: false, error: "Unauthorized" };
  }

  const validated = riskSchema.safeParse(data);
  if (!validated.success) {
    return { success: false, error: "Validation failed" };
  }

  const values = validated.data;

  try {
    await prisma.riskAssessmentRow.deleteMany({ where: { riskId: id } });

    const risk = await prisma.risk.update({
      where: { id },
      data: {
        ref: values.ref!,
        workActivity: values.workActivity ?? "",
        projectVoyage: values.projectVoyage?.trim() || null,
        initiator: values.initiator!,
        initiationDate: values.initiationDate!,
        reviewDate: values.reviewDate ?? null,
        vesselDepartment: values.vesselDepartment ?? null,
        fleet: values.fleet ?? null,
        raType: values.raType!,
        libraryIndex: values.libraryIndex ?? null,
        libraryCategory: values.libraryCategory ?? null,
        defectRelated: values.defectRelated ?? false,
        initiatorComment: values.initiatorComment ?? null,
        alternativeWays: values.alternativeWays ?? false,
        alternativeWaysText: values.alternativeWaysText ?? null,
        approvedBy: values.approvedBy ?? null,
        emergencyResponse: values.emergencyResponse ?? null,
        masterOowDpo: values.masterOowDpo ?? null,
        personInCharge: values.personInCharge ?? null,
        authorizedTeamLeader: values.authorizedTeamLeader ?? null,
        equipmentOperator: values.equipmentOperator ?? null,
        attendeesWorkTeam: values.attendeesWorkTeam ?? null,
        state: "TEMPLATE", // always stays TEMPLATE
        stateUpdatedById: userId,

        assessmentRows: {
          create: (values.assessmentRows ?? []).map((row, index) => ({
            hazard: row.hazard ?? "",
            impact: row.impact ?? "",
            existingControls: row.existingControls ?? "",
            sct: row.sct ?? null,
            c: row.c ?? null,
            f: row.f ?? null,
            rf: row.rf ?? null,
            rfColor: row.rfColor ?? null,
            order: index,
            responsiblePerson: row.responsiblePerson ?? null,
            additionalMeasures: {
              create: (row.additionalMeasures ?? []).map((m, mIndex) => ({
                furtherAction: m.furtherAction ?? null,
                c: m.c ?? null,
                f: m.f ?? null,
                rf: m.rf ?? null,
                rfColor: m.rfColor ?? null,
                order: mIndex,
              })),
            },
          })),
        },
      },
    });

    await logActivity({
      user,
      module: "RISK",
      action: "EDITED",
      recordType: "Risk Template",
      recordId: risk.id,
      recordLabel: risk.ref,
    });

    return { success: true, id: risk.id };
  } catch (error) {
    console.error("updateTemplate error:", error);
    return { success: false, error: "Failed to update template" };
  }
}

export async function createDraftFromTemplate(templateId: string) {
  const { userId } = await auth();
  if (!userId) redirect("/sign-in");

  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) return { success: false, error: "User not found" };

  try {
    // Fetch the template with all nested data
    const template = await prisma.risk.findUnique({
      where: { id: templateId },
      include: {
        assessmentRows: {
          orderBy: { order: "asc" },
          include: {
            additionalMeasures: { orderBy: { order: "asc" } },
          },
        },
      },
    });

    if (!template) return { success: false, error: "Template not found" };
    if (template.state !== "TEMPLATE") {
      return { success: false, error: "Only templates can be cloned" };
    }

    // Count existing drafts/completed from this template to get next number
    const existingCount = await prisma.risk.count({
      where: { cloneOf: template.ref },
    });
    const draftNumber = existingCount + 1;

    // New draft's initiation date defaults to today — used in the ref
    const initiationDate = new Date();
    const dateStr = initiationDate.toISOString().split("T")[0]; // YYYY-MM-DD

    const draftRef = `${template.ref}_${dateStr}_DRAFT_${draftNumber}`;

    // Create the draft as a clone of the template
    const draft = await prisma.risk.create({
      data: {
        ref: draftRef,
        cloneOf: template.ref,
        workActivity: template.workActivity,
        projectVoyage: template.projectVoyage,
        initiator: user.name ?? user.email,
        initiationDate: initiationDate, // ← now matches the ref's date
        reviewDate: template.reviewDate,
        vesselDepartment: template.vesselDepartment,
        fleet: template.fleet,
        raType: template.raType,
        libraryIndex: template.libraryIndex,
        libraryCategory: template.libraryCategory,
        defectRelated: template.defectRelated,
        initiatorComment: template.initiatorComment,
        alternativeWays: template.alternativeWays,
        alternativeWaysText: template.alternativeWaysText,
        emergencyResponse: template.emergencyResponse,
        masterOowDpo: template.masterOowDpo,
        personInCharge: template.personInCharge,
        authorizedTeamLeader: template.authorizedTeamLeader,
        equipmentOperator: template.equipmentOperator,
        attendeesWorkTeam: template.attendeesWorkTeam,
        state: "DRAFT",
        createdById: userId,

        // Clone all assessment rows
        assessmentRows: {
          create: template.assessmentRows.map((row, index) => ({
            hazard: row.hazard,
            impact: row.impact,
            existingControls: row.existingControls,
            sct: row.sct,
            c: row.c,
            f: row.f,
            rf: row.rf,
            rfColor: row.rfColor,
            order: index,
            responsiblePerson: row.responsiblePerson,
            additionalMeasures: {
              create: row.additionalMeasures.map((m, mIndex) => ({
                furtherAction: m.furtherAction,
                c: m.c,
                f: m.f,
                rf: m.rf,
                rfColor: m.rfColor,
                order: mIndex,
              })),
            },
          })),
        },
      },
    });

    // Notify Admins + Managers + the vessel that owns this draft
    await sendRiskNotification({
      action: "Draft Created",
      risk: {
        id: draft.id,
        ref: draft.ref,
        workActivity: draft.workActivity,
        state: draft.state,
      },
      ownerId: draft.createdById,
      actorName: user.name ?? user.email,
      actorId: userId,
    });

    // Revalidate dashboard so new draft appears immediately
    revalidatePath("/dashboard");
    await logActivity({
      user,
      module: "RISK",
      action: "DRAFT_CREATED",
      recordType: "Risk Assessment",
      recordId: draft.id,
      recordLabel: draft.ref,
    });

    return { success: true, id: draft.id };
  } catch (error) {
    console.error("createDraftFromTemplate error:", error);
    return { success: false, error: "Failed to create draft" };
  }
}

/**
 * submitDraft — Changes a DRAFT risk to COMPLETED
 *
 * Updates the draft in place — same row, state changes to COMPLETED.
 * The original template is never touched.
 * ADMIN / MANAGER can submit any draft · MEMBER only their own.
 *
 * @param id - The id of the DRAFT risk to complete
 * @param data - Updated form values
 * @returns { success: true, id: string } or { success: false, error: string }
 */

export async function submitDraft(id: string, data: RiskFormValues) {
  const { userId } = await auth();
  if (!userId) redirect("/sign-in");

  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) return { success: false, error: "User not found" };

  // Validate with full schema
  const validated = riskSchema.safeParse(data);
  if (!validated.success) {
    return { success: false, error: "Validation failed" };
  }

  const values = validated.data;

  try {
    // Check it's actually a draft
    const existing = await prisma.risk.findUnique({ where: { id } });
    if (!existing) return { success: false, error: "Risk not found" };
    if (existing.state !== "DRAFT") {
      return { success: false, error: "Only drafts can be submitted" };
    }
    // MEMBER can only submit their own drafts
    if (!canChangeOwnRisk(user, existing)) {
      return { success: false, error: "You can only submit your own drafts" };
    }

    // Build new ref: base ref + initiation date + COMPLETED_N (preserving the draft's number)
    const dateStr = values.initiationDate.toISOString().split("T")[0]; // YYYY-MM-DD

    // Extract the base ref (everything before the first "_" if it exists, otherwise the whole existing ref)
    const baseRefMatch = existing.ref.match(
      /^(.+?)_\d{4}-\d{2}-\d{2}_DRAFT_(\d+)$/,
    );
    const baseRef = baseRefMatch ? baseRefMatch[1] : existing.ref;
    const draftNumber = baseRefMatch ? baseRefMatch[2] : "1";

    const cleanRef = `${baseRef}_${dateStr}_COMPLETED_${draftNumber}`;

    // Delete existing nested records and recreate from form data
    await prisma.riskAssessmentRow.deleteMany({ where: { riskId: id } });

    // Update draft → COMPLETED
    const risk = await prisma.risk.update({
      where: { id },
      data: {
        ref: cleanRef,
        workActivity: values.workActivity,
        projectVoyage: values.projectVoyage?.trim() || null,
        initiationDate: values.initiationDate,
        reviewDate: values.reviewDate ?? null,
        initiatorComment: values.initiatorComment ?? null,
        alternativeWays: values.alternativeWays,
        alternativeWaysText: values.alternativeWaysText ?? null,
        approvedBy: values.approvedBy ?? null,
        masterOowDpo: values.masterOowDpo ?? null,
        personInCharge: values.personInCharge ?? null,
        authorizedTeamLeader: values.authorizedTeamLeader ?? null,
        equipmentOperator: values.equipmentOperator ?? null,
        attendeesWorkTeam: values.attendeesWorkTeam ?? null,
        state: "COMPLETED",
        stateUpdatedById: userId,

        assessmentRows: {
          create: values.assessmentRows.map((row, index) => ({
            hazard: row.hazard,
            impact: row.impact,
            existingControls: row.existingControls ?? "",
            sct: row.sct ?? null,
            c: row.c ?? null,
            f: row.f ?? null,
            rf: row.rf ?? null,
            rfColor: row.rfColor ?? null,
            order: index,
            responsiblePerson: row.responsiblePerson ?? null,
            additionalMeasures: {
              create: (row.additionalMeasures ?? []).map((m, mIndex) => ({
                furtherAction: m.furtherAction ?? null,
                c: m.c ?? null,
                f: m.f ?? null,
                rf: m.rf ?? null,
                rfColor: m.rfColor ?? null,
                order: mIndex,
              })),
            },
          })),
        },
      },
    });

    // Notify Admins + Managers + the vessel that owns this risk
    // (owner = who created the draft, even if a Manager submits it)
    await sendRiskNotification({
      action: "Draft Submitted (Completed)",
      risk: {
        id: risk.id,
        ref: risk.ref,
        workActivity: risk.workActivity,
        state: risk.state,
      },
      ownerId: risk.createdById,
      actorName: user.name ?? user.email,
      actorId: userId,
    });

    await logActivity({
      user,
      module: "RISK",
      action: "COMPLETED",
      recordType: "Risk Assessment",
      recordId: risk.id,
      recordLabel: risk.ref,
    });

    return { success: true, id: risk.id };
  } catch (error) {
    console.error("submitDraft error:", error);
    return { success: false, error: "Failed to submit draft" };
  }
}

/**
 * deleteRisk — Permanently deletes a risk assessment
 *
 * Permission rules:
 *  - TEMPLATE state → ADMIN only can delete
 *  - DRAFT / COMPLETED state → ADMIN and MANAGER can delete
 *  - MEMBER → cannot delete anything
 *
 * Cascade delete handles all related records automatically:
 * RiskAssessmentRow, AdditionalMeasure, TeamMember
 *
 * @param id - The cuid of the risk to delete
 * @returns { success: true } or { success: false, error: string }
 */

export async function deleteRisk(id: string) {
  // 1. Check authentication
  const { userId } = await auth();
  if (!userId) redirect("/sign-in");

  // 2. Get current user
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) return { success: false, error: "User not found" };

  try {
    // 3. Fetch the risk to check its state
    const existing = await prisma.risk.findUnique({ where: { id } });
    if (!existing) return { success: false, error: "Risk not found" };

    // 4. Templates — ADMIN only
    if (existing.state === "TEMPLATE" && user.role !== "ADMIN") {
      return { success: false, error: "Only Admin can delete templates" };
    }

    // 5. Members can only delete their OWN drafts
    if (user.role === "MEMBER") {
      if (existing.state !== "DRAFT") {
        return { success: false, error: "You can only delete drafts" };
      }
      if (existing.createdById !== userId) {
        return { success: false, error: "You can only delete your own drafts" };
      }
    }

    // 6. Cascade handles all related records automatically
    await prisma.risk.delete({ where: { id } });

    await logActivity({
      user,
      module: "RISK",
      action: "DELETED",
      recordType: existing.state === "TEMPLATE" ? "Risk Template" : "Risk Assessment",
      recordId: existing.id,
      recordLabel: existing.ref,
    });

    return { success: true };
  } catch (error) {
    console.error("deleteRisk error:", error);
    return { success: false, error: "Failed to delete risk assessment" };
  }
}

/**
 * updateRisk — Updates an existing DRAFT risk assessment
 *
 * Always saves as DRAFT state — for saving progress while editing.
 * To submit a draft as COMPLETED use submitDraft instead.
 * ADMIN / MANAGER can update any draft · MEMBER only their own.
 *
 * @param id - The cuid of the risk to update
 * @param data - Form values
 * @returns { success: true, id: string } or { success: false, error: string }
 */
export async function updateRisk(id: string, data: RiskFormValues) {
  const { userId } = await auth();
  if (!userId) redirect("/sign-in");

  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) return { success: false, error: "User not found" };

  const validated = riskDraftSchema.safeParse(data);
  if (!validated.success) {
    return { success: false, error: "Validation failed" };
  }

  const values = validated.data;

  try {
    // Check access BEFORE deleting anything
    const existing = await prisma.risk.findUnique({ where: { id } });
    if (!existing) return { success: false, error: "Risk not found" };
    // MEMBER can only update their own drafts
    if (!canChangeOwnRisk(user, existing)) {
      return { success: false, error: "You can only edit your own drafts" };
    }

    await prisma.riskAssessmentRow.deleteMany({ where: { riskId: id } });

    // Rebuild ref using the CURRENT initiation date, preserving base ref + draft number
    let refToSave = values.ref!;

    if (existing && values.initiationDate) {
      const dateStr = values.initiationDate.toISOString().split("T")[0];
      const baseRefMatch = existing.ref.match(
        /^(.+?)_\d{4}-\d{2}-\d{2}_DRAFT_(\d+)$/,
      );
      if (baseRefMatch) {
        const baseRef = baseRefMatch[1];
        const draftNumber = baseRefMatch[2];
        refToSave = `${baseRef}_${dateStr}_DRAFT_${draftNumber}`;
      }
    }

    const risk = await prisma.risk.update({
      where: { id },
      data: {
        ref: refToSave,
        workActivity: values.workActivity ?? "",
        projectVoyage: values.projectVoyage?.trim() || null,
        initiator: values.initiator!,
        initiationDate: values.initiationDate!,
        reviewDate: values.reviewDate ?? null,
        vesselDepartment: values.vesselDepartment ?? null,
        fleet: values.fleet ?? null,
        raType: values.raType!,
        libraryIndex: values.libraryIndex ?? null,
        libraryCategory: values.libraryCategory ?? null,
        defectRelated: values.defectRelated ?? false,
        initiatorComment: values.initiatorComment ?? null,
        alternativeWays: values.alternativeWays ?? false,
        alternativeWaysText: values.alternativeWaysText ?? null,
        approvedBy: values.approvedBy ?? null,
        emergencyResponse: values.emergencyResponse ?? null,
        masterOowDpo: values.masterOowDpo ?? null,
        personInCharge: values.personInCharge ?? null,
        authorizedTeamLeader: values.authorizedTeamLeader ?? null,
        equipmentOperator: values.equipmentOperator ?? null,
        attendeesWorkTeam: values.attendeesWorkTeam ?? null,
        state: "DRAFT",
        stateUpdatedById: userId,

        assessmentRows: {
          create: (values.assessmentRows ?? []).map((row, index) => ({
            hazard: row.hazard ?? "",
            impact: row.impact ?? "",
            existingControls: row.existingControls ?? "",
            sct: row.sct ?? null,
            c: row.c ?? null,
            f: row.f ?? null,
            rf: row.rf ?? null,
            rfColor: row.rfColor ?? null,
            order: index,
            responsiblePerson: row.responsiblePerson ?? null,
            additionalMeasures: {
              create: (row.additionalMeasures ?? []).map((m, mIndex) => ({
                furtherAction: m.furtherAction ?? null,
                c: m.c ?? null,
                f: m.f ?? null,
                rf: m.rf ?? null,
                rfColor: m.rfColor ?? null,
                order: mIndex,
              })),
            },
          })),
        },
      },
    });

    await logActivity({
      user,
      module: "RISK",
      action: "DRAFT_SAVED",
      recordType: "Risk Assessment",
      recordId: risk.id,
      recordLabel: risk.ref,
    });

    return { success: true, id: risk.id };
  } catch (error) {
    console.error("updateRisk error:", error);
    return { success: false, error: "Failed to update risk" };
  }
}

/**
 * updateCompleted — Updates only the dates on a COMPLETED risk
 *
 * COMPLETED risks are mostly locked — only initiationDate and
 * reviewDate can be modified. ADMIN / MANAGER any · MEMBER only their own.
 * Ref is rebuilt to reflect the updated initiation date.
 *
 * @param id - The cuid of the COMPLETED risk
 * @param initiationDate - New initiation date
 * @param reviewDate - New review date (optional)
 * @returns { success: true } or { success: false, error: string }
 */
export async function updateCompleted(
  id: string,
  initiationDate: Date,
  reviewDate: Date | null,
) {
  // 1. Check authentication
  const { userId } = await auth();
  if (!userId) redirect("/sign-in");

  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) return { success: false, error: "User not found" };

  try {
    // 2. Verify risk exists and is COMPLETED
    const existing = await prisma.risk.findUnique({ where: { id } });
    if (!existing) return { success: false, error: "Risk not found" };
    if (existing.state !== "COMPLETED") {
      return {
        success: false,
        error: "Only completed risks can be updated this way",
      };
    }
    // MEMBER can only update their own completed risks
    if (!canChangeOwnRisk(user, existing)) {
      return { success: false, error: "You can only edit your own risks" };
    }

    // 3. Rebuild ref using the new initiation date, preserving base ref + completed number
    const dateStr = initiationDate.toISOString().split("T")[0];
    const baseRefMatch = existing.ref.match(
      /^(.+?)_\d{4}-\d{2}-\d{2}_COMPLETED_(\d+)$/,
    );
    let refToSave = existing.ref;

    if (baseRefMatch) {
      const baseRef = baseRefMatch[1];
      const completedNumber = baseRefMatch[2];
      refToSave = `${baseRef}_${dateStr}_COMPLETED_${completedNumber}`;
    }

    // 4. Update ref + the two date fields — everything else stays locked
    await prisma.risk.update({
      where: { id },
      data: {
        ref: refToSave,
        initiationDate,
        reviewDate: reviewDate ?? null,
        stateUpdatedById: userId,
      },
    });

    await logActivity({
      user,
      module: "RISK",
      action: "EDITED",
      recordType: "Risk Assessment",
      recordId: existing.id,
      recordLabel: refToSave,
    });

    return { success: true };
  } catch (error) {
    console.error("updateCompleted error:", error);
    return { success: false, error: "Failed to update completed risk" };
  }
}