"use server"

import { revalidatePath } from "next/cache"
import { withAgency } from "@/lib/tenant"
import { getActiveSubAccountId } from "./subaccounts"
import { generateAiReply } from "./ai"

function isStaffOnlyRole(userId?: string, userRole?: string): boolean {
  if (!userId || !userRole) return false
  const normalized = userRole.toLowerCase()
  return !normalized.includes("owner") && !normalized.includes("admin")
}

export const getDeals = withAgency(async ({ db, userId, userRole }) => {
  const subAgencyId = await getActiveSubAccountId()

  const whereClause: any = {}
  if (subAgencyId) {
    whereClause.subAgencyId = subAgencyId
  }

  if (isStaffOnlyRole(userId, userRole)) {
    whereClause.assignedRepId = userId
  }

  return db.deal.findMany({
    where: whereClause,
    include: { contact: true, assignedRep: { select: { id: true, name: true, email: true } } },
    orderBy: { updatedAt: "desc" },
  })
})

export const updateDealStage = withAgency(
  async ({ db, userId, userRole }, dealId: string, newStage: string) => {
    const cleanStage = typeof newStage === "string" ? newStage.trim() : ""
    if (!cleanStage) throw new Error("Stage is required")

    const whereClause: any = { id: dealId }
    if (isStaffOnlyRole(userId, userRole)) {
      whereClause.assignedRepId = userId
    }

    const deal = await db.deal.updateMany({
      where: whereClause,
      data: { stage: cleanStage },
    })

    if (deal.count === 0) {
      throw new Error("Deal not found or access denied")
    }

    revalidatePath("/crm/deals")
    return { id: dealId, stage: cleanStage }
  },
  { role: "member" }
)

export const createDeal = withAgency(
  async (
    { db, agencyId, userId, userRole },
    data: {
      title: string
      value: number
      stage: string
      contactId?: string
      pipelineId?: string
      stageId?: string
    }
  ) => {
    const cleanTitle = typeof data?.title === "string" ? data.title.trim() : ""
    if (!cleanTitle) throw new Error("Deal title is required")

    const numericValue = Number(data?.value ?? 0)
    if (!Number.isFinite(numericValue) || numericValue < 0) {
      throw new Error("Deal value must be a valid non-negative number")
    }

    const cleanStage = typeof data?.stage === "string" && data.stage.trim() ? data.stage.trim() : "lead"

    const subAgencyId = await getActiveSubAccountId()

    let verifiedContactId: string | null = null
    if (typeof data?.contactId === "string" && data.contactId.trim()) {
      const contactWhere: any = { id: data.contactId.trim() }
      if (isStaffOnlyRole(userId, userRole)) {
        contactWhere.assignedRepId = userId
      }
      const ownedContact = await db.contact.findFirst({
        where: contactWhere,
        select: { id: true },
      })
      if (!ownedContact) {
        throw new Error("Contact not found or access denied")
      }
      verifiedContactId = ownedContact.id
    }

    let verifiedPipelineId: string | null = null
    let verifiedStageId: string | null = null
    if (typeof data?.pipelineId === "string" && data.pipelineId.trim()) {
      const ownedPipeline = await db.pipeline.findFirst({
        where: { id: data.pipelineId.trim() },
        select: { id: true, stages: { select: { id: true } } },
      })
      if (!ownedPipeline) {
        throw new Error("Pipeline not found or access denied")
      }
      verifiedPipelineId = ownedPipeline.id
      if (typeof data?.stageId === "string" && data.stageId.trim()) {
        const stageMatch = ownedPipeline.stages.some((s) => s.id === data.stageId?.trim())
        if (!stageMatch) {
          throw new Error("Pipeline stage not found")
        }
        verifiedStageId = data.stageId.trim()
      }
    }

    const deal = await db.deal.create({
      data: {
        agencyId,
        subAgencyId,
        title: cleanTitle,
        value: numericValue,
        stage: cleanStage,
        contactId: verifiedContactId,
        pipelineId: verifiedPipelineId,
        stageId: verifiedStageId,
        ...(isStaffOnlyRole(userId, userRole) ? { assignedRepId: userId } : {}),
      },
    })

    revalidatePath("/crm/deals")
    return deal
  },
  { role: "member" }
)

export const generateDealInsights = withAgency(
  async ({ db, userId, userRole }, dealId: string) => {
    const whereClause: any = { id: dealId }
    if (isStaffOnlyRole(userId, userRole)) {
      whereClause.assignedRepId = userId
    }

    const deal = await db.deal.findFirst({
      where: whereClause,
      include: {
        contact: {
          include: {
            conversations: {
              include: {
                messages: {
                  orderBy: { createdAt: "desc" },
                  take: 15,
                },
              },
            },
          },
        },
      },
    })

    if (!deal) throw new Error("Deal not found")

    const history: string[] = []
    if (deal.contact?.conversations) {
      deal.contact.conversations.forEach((conv) => {
        const sortedMsgs = [...conv.messages].reverse()
        sortedMsgs.forEach((m) => {
          history.push(`[${m.createdAt.toISOString()}] ${m.isOutbound ? "Agent" : "Customer"}: ${m.content}`)
        })
      })
    }

    const contextPayload = `
Deal Title: ${deal.title}
Deal Value: $${deal.value}
Current Stage: ${deal.stage}
Contact Name: ${deal.contact?.firstName || "Unknown"} ${deal.contact?.lastName || ""}
Company: ${deal.contact?.company || "N/A"}

Recent Communication History:
${history.length > 0 ? history.join("\n") : "No recent communications."}
    `

    const aiRes = await generateAiReply("deal_insights", contextPayload)
    if (!aiRes.success || !aiRes.data) {
      throw new Error(aiRes.error || "Failed to generate AI insights")
    }

    let parsed
    try {
      const rawJson = aiRes.data.replace(/```json/gi, "").replace(/```/g, "").trim()
      parsed = JSON.parse(rawJson)
    } catch {
      console.error("Failed to parse AI JSON:", aiRes.data)
      throw new Error("AI returned invalid JSON format")
    }

    return parsed
  },
  { role: "member" }
)

export const getPipelineVelocityMetrics = withAgency(async ({ db, userId, userRole }) => {
  const subAgencyId = await getActiveSubAccountId()
  const whereClause: any = {}
  if (subAgencyId) {
    whereClause.subAgencyId = subAgencyId
  }
  if (isStaffOnlyRole(userId, userRole)) {
    whereClause.assignedRepId = userId
  }

  const deals = await db.deal.findMany({
    where: whereClause,
    orderBy: { updatedAt: "desc" },
  })

  const now = Date.now()
  const rottingThresholdDays = 14
  const staleThresholdDays = 7

  let rottingCount = 0
  let staleCount = 0
  let totalAgeDays = 0

  const dealsWithMetrics = deals.map((deal) => {
    const daysInStage = Math.max(
      0,
      Math.floor((now - new Date(deal.updatedAt).getTime()) / (1000 * 60 * 60 * 24))
    )
    totalAgeDays += daysInStage

    const isRotting = daysInStage >= rottingThresholdDays && deal.stage !== "won" && deal.stage !== "lost"
    const isStale = daysInStage >= staleThresholdDays && !isRotting && deal.stage !== "won" && deal.stage !== "lost"

    if (isRotting) rottingCount++
    if (isStale) staleCount++

    return {
      ...deal,
      daysInStage,
      isRotting,
      isStale,
    }
  })

  const avgDaysInStage = deals.length > 0 ? Math.round(totalAgeDays / deals.length) : 0
  const wonDeals = deals.filter((d) => d.stage === "won" || d.stage?.toLowerCase().includes("won"))
  const winRate = deals.length > 0 ? Math.round((wonDeals.length / deals.length) * 100) : 0

  return {
    totalDeals: deals.length,
    rottingCount,
    staleCount,
    avgDaysInStage,
    winRate,
    deals: dealsWithMetrics,
  }
})
