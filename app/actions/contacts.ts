"use server"

import crypto from "crypto"
import { revalidatePath } from "next/cache"
import { withAgency } from "@/lib/tenant"
import { triggerWorkflowsInternal } from "@/lib/workflow-engine"
import { inngest } from "@/lib/inngest/client"
import { getActiveSubAccountId } from "./subaccounts"

function isStaffOnlyRole(userId?: string, userRole?: string): boolean {
  if (!userId || !userRole) return false
  const normalized = userRole.toLowerCase()
  return !normalized.includes("owner") && !normalized.includes("admin")
}

export const getContacts = withAgency(async ({ db, userId, userRole }) => {
  const subAgencyId = await getActiveSubAccountId()

  const whereClause: any = {}
  if (subAgencyId) {
    whereClause.subAgencyId = subAgencyId
  }

  if (isStaffOnlyRole(userId, userRole)) {
    whereClause.assignedRepId = userId
  }

  return db.contact.findMany({
    where: whereClause,
    orderBy: { createdAt: "desc" },
    include: { assignedRep: { select: { id: true, name: true, email: true } } },
  })
})

export const createContact = withAgency(
  async (
    { db, agencyId, userId, userRole },
    data: {
      firstName: string
      lastName?: string
      email?: string
      phone?: string
      company?: string
      tags?: string
    }
  ) => {
    const cleanFirstName = typeof data?.firstName === "string" ? data.firstName.trim() : ""
    if (!cleanFirstName) {
      throw new Error("First name is required")
    }

    const subAgencyId = await getActiveSubAccountId()

    const cleanEmail =
      typeof data?.email === "string" && data.email.trim()
        ? data.email.trim().toLowerCase()
        : null
    const cleanPhone =
      typeof data?.phone === "string" && data.phone.trim() ? data.phone.trim() : null

    const contact = await db.contact.create({
      data: {
        agencyId,
        subAgencyId,
        firstName: cleanFirstName,
        lastName: typeof data?.lastName === "string" && data.lastName.trim() ? data.lastName.trim() : null,
        email: cleanEmail,
        phone: cleanPhone,
        company: typeof data?.company === "string" && data.company.trim() ? data.company.trim() : null,
        tags: typeof data?.tags === "string" && data.tags.trim() ? data.tags.trim() : null,
        ...(isStaffOnlyRole(userId, userRole) ? { assignedRepId: userId } : {}),
      },
    })

    // Trigger any active workflows for contact creation
    await triggerWorkflowsInternal(agencyId, "contact_created", { contactId: contact.id }, subAgencyId)

    revalidatePath("/crm/contacts")
    return contact
  },
  { role: "member" }
)

export const deleteContact = withAgency(
  async ({ db }, id: string) => {
    const deleted = await db.contact.deleteMany({
      where: { id },
    })

    if (deleted.count === 0) {
      throw new Error("Contact not found or access denied")
    }

    revalidatePath("/crm/contacts")
    return { id }
  },
  { role: "admin" }
)

/**
 * GDPR / CCPA Full Data Portability Export
 */
export const exportContactData = withAgency(
  async ({ db, userId, userRole }, contactId: string) => {
    const whereClause: any = { id: contactId }
    if (isStaffOnlyRole(userId, userRole)) {
      whereClause.assignedRepId = userId
    }

    const contact = await db.contact.findFirst({
      where: whereClause,
      include: {
        deals: true,
        conversations: { include: { messages: true } },
        appointments: true,
        reviews: true,
        reviewRequests: true,
        formSubmissions: true,
      },
    })

    if (!contact) throw new Error("Contact not found")

    return {
      exportedAt: new Date().toISOString(),
      format: "GDPR_CCPA_PORTABILITY_V1",
      contact,
    }
  },
  { role: "member" }
)

/**
 * GDPR "Right to be Forgotten" - Cryptographic Anonymization
 */
export const anonymizeContact = withAgency(
  async ({ db }, contactId: string) => {
    const contact = await db.contact.findFirst({ where: { id: contactId } })
    if (!contact) throw new Error("Contact not found")

    const hash = crypto.createHash("sha256").update(contact.id).digest("hex").slice(0, 8)

    await db.contact.updateMany({
      where: { id: contactId },
      data: {
        firstName: "Anonymized",
        lastName: `User-${hash}`,
        email: `anonymized-${hash}@deleted.gdpr`,
        phone: null,
        company: null,
        tags: "gdpr_anonymized",
        dndEnabled: true,
        emailSuppressed: true,
        deletedAt: new Date(),
      },
    })

    revalidatePath("/crm/contacts")
    return { success: true, anonymizedId: contactId }
  },
  { role: "admin" }
)

/**
 * Trigger Asynchronous CSV Bulk Lead Import Worker
 */
export const triggerBulkImportJob = withAgency(
  async ({ agencyId }, rows: any[], tags?: string) => {
    if (!Array.isArray(rows) || rows.length === 0) {
      throw new Error("At least one contact row is required")
    }
    if (rows.length > 5000) {
      throw new Error("Maximum 5,000 rows per bulk import job")
    }

    await inngest.send({
      name: "contacts.bulk_import",
      data: {
        agencyId,
        rows,
        tags: typeof tags === "string" && tags.trim() ? tags.trim() : "csv_import",
      },
    })

    return { success: true, queuedRows: rows.length }
  },
  { role: "admin" }
)
