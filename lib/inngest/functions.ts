import { inngest } from "./client"
import { db } from "@/lib/db"
import { deliverMessage } from "@/lib/messaging"
import { publishSocialPostInternal } from "@/lib/social"
import { runSingleWorkflowAction } from "@/lib/workflow-engine"
import { pusherServer } from "@/lib/pusher"

const VALID_SLEEP_DURATION = /^\d+\s*(s|m|h|d|w)$/i

function sanitizeSleepDuration(raw: unknown, fallback: string): string {
  if (typeof raw === "number" && Number.isFinite(raw) && raw > 0 && raw <= 365 * 24) {
    return `${Math.floor(raw)}h`
  }
  if (typeof raw === "string") {
    const trimmed = raw.trim()
    if (/^\d+$/.test(trimmed)) {
      const n = Number(trimmed)
      if (n > 0 && n <= 365 * 24) return `${n}h`
    }
    if (VALID_SLEEP_DURATION.test(trimmed)) {
      return trimmed
    }
  }
  return fallback
}

export const executeWorkflowEngine = inngest.createFunction(
  {
    id: "execute-workflow-engine",
    triggers: { event: "workflow.execute" },
  },
  async ({ event, step }) => {
    const { workflowId, contactId } = (event.data || {}) as {
      workflowId?: string
      contactId?: string
    }

    if (!workflowId) {
      return { error: "Missing workflowId" }
    }

    const workflow = await step.run("fetch-workflow-and-contact", async () => {
      const wf = await db.workflow.findFirst({
        where: { id: workflowId, status: "active", deletedAt: null },
        include: {
          actions: { orderBy: { order: "asc" } },
          agency: { select: { id: true, name: true, customDomain: true, subdomain: true } },
        },
      })

      const contact =
        wf && contactId
          ? await db.contact.findFirst({
              where: { id: contactId, agencyId: wf.agencyId, deletedAt: null },
              include: {
                deals: {
                  where: { deletedAt: null },
                  take: 1,
                  orderBy: { updatedAt: "desc" },
                },
              },
            })
          : null

      return { wf, contact }
    })

    if (!workflow?.wf) return { error: "Workflow not found or inactive" }

    const { wf } = workflow
    let hadWait = false

    for (const action of wf.actions) {
      let config: Record<string, any> = {}
      try {
        if (action.config) config = JSON.parse(action.config)
      } catch {}

      if (action.type === "wait") {
        hadWait = true
        const duration = sanitizeSleepDuration(config.duration, "24h")
        await step.sleep(`wait-${action.id}`, duration)
      } else if (action.type === "wait_delay" || action.type === "delay" || action.type === "sleep") {
        hadWait = true
        const duration = sanitizeSleepDuration(config.duration || config.delay, "1d")
        await step.sleep(`sleep-delay-${action.id}`, duration)
      } else {
        await step.run(`action-${action.type}-${action.id}`, async () => {
          // Re-fetch contact after waits so opt-outs (DND / emailSuppressed) & deletions are honored
          const currentContact =
            contactId && hadWait
              ? await db.contact.findFirst({
                  where: { id: contactId, agencyId: wf.agencyId, deletedAt: null },
                  include: {
                    deals: {
                      where: { deletedAt: null },
                      take: 1,
                      orderBy: { updatedAt: "desc" },
                    },
                  },
                })
              : workflow.contact

          if (contactId && !currentContact) {
            return { status: "skipped", detail: "Contact deleted or unavailable" }
          }

          const context = {
            contact: currentContact || undefined,
            agency: wf.agency || undefined,
            deal: currentContact?.deals?.[0] || undefined,
          }

          return runSingleWorkflowAction(wf, currentContact, action, context)
        })
      }
    }

    return { success: true, completedActions: wf.actions.length }
  }
)

export const cronReviewRequests = inngest.createFunction(
  {
    id: "cron-daily-review-requests",
    triggers: { cron: "0 9 * * *" },
  },
  async ({ step }) => {
    const pendingRequests = await step.run("process-review-requests", async () => {
      const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000)
      const reviews = await db.reviewRequest.findMany({
        where: { status: "pending", createdAt: { gte: yesterday } },
        include: {
          contact: true,
          agency: { select: { id: true, name: true } },
        },
        take: 50,
      })

      let sentCount = 0
      const baseUrl = (process.env.NEXT_PUBLIC_APP_URL || "https://nexlin-virid.vercel.app").replace(/\/$/, "")

      for (const r of reviews) {
        try {
          const channel = r.channel === "sms" ? "sms" : "email"
          const contact = r.contact

          if (
            !contact ||
            contact.deletedAt ||
            (channel === "email" && (!contact.email || contact.emailSuppressed)) ||
            (channel === "sms" && (!contact.phone || contact.dndEnabled))
          ) {
            await db.reviewRequest.updateMany({
              where: { id: r.id, agencyId: r.agencyId },
              data: { status: "failed" },
            })
            continue
          }

          const agencyName = r.agency?.name || "Our Business"
          const contactName = `${contact.firstName || "there"} ${contact.lastName || ""}`.trim()
          const reviewLink = `${baseUrl}/review/${r.agencyId}`

          const delivery = await deliverMessage({
            agencyId: r.agencyId,
            channel,
            contact,
            subject: channel === "email" ? `How was your experience with ${agencyName}?` : undefined,
            content: `Hi ${contactName}! How was your experience with ${agencyName}? Leave us a quick review: ${reviewLink}`,
          })

          await db.reviewRequest.updateMany({
            where: { id: r.id, agencyId: r.agencyId },
            data: { status: delivery.ok ? "sent" : "failed" },
          })

          if (delivery.ok) sentCount++
        } catch (e) {
          console.warn(`cronReviewRequests: failed to process review ${r.id}:`, e)
          await db.reviewRequest
            .updateMany({
              where: { id: r.id, agencyId: r.agencyId },
              data: { status: "failed" },
            })
            .catch(() => {})
        }
      }

      return sentCount
    })

    return { success: true, processed: pendingRequests }
  }
)

export const cronUsageRebillingSync = inngest.createFunction(
  {
    id: "cron-hourly-rebilling-sync",
    triggers: { cron: "0 * * * *" },
  },
  async ({ step }) => {
    const activeAgencies = await step.run("reconcile-agencies", async () => {
      return db.agency.count({
        where: { status: "active" },
      })
    })

    return { success: true, processedAgencies: activeAgencies }
  }
)

/**
 * Asynchronous Bulk Lead Import Worker with Deduplication
 */
export const bulkImportContactsJob = inngest.createFunction(
  {
    id: "contacts-bulk-import",
    triggers: { event: "contacts.bulk_import" },
  },
  async ({ event, step }) => {
    const { agencyId, rows, tags = "csv_import" } = (event.data || {}) as {
      agencyId?: string
      rows?: Array<Record<string, any>>
      tags?: string
    }

    if (!agencyId || !Array.isArray(rows)) {
      return { success: false, error: "Invalid payload: agencyId and rows array required" }
    }

    const boundedRows = rows.slice(0, 5000)

    const results = await step.run("process-contact-chunks", async () => {
      let created = 0
      let updated = 0
      let failed = 0

      for (const row of boundedRows) {
        try {
          const email = row.email ? String(row.email).trim().toLowerCase() : undefined
          const rawPhone = row.phone ? String(row.phone).replace(/[^\d+]/g, "").trim() : undefined
          const firstName = row.firstName || row.name?.split(" ")?.[0] || "Contact"
          const lastName = row.lastName || row.name?.split(" ")?.slice(1)?.join(" ") || ""

          if (!email && !rawPhone) {
            failed++
            continue
          }

          const existing = await db.contact.findFirst({
            where: {
              agencyId,
              deletedAt: null,
              OR: [
                ...(email ? [{ email }] : []),
                ...(rawPhone ? [{ phone: rawPhone }] : []),
              ],
            },
          })

          if (existing) {
            const mergedTags = Array.from(
              new Set(
                `${existing.tags || ""},${tags}`
                  .split(",")
                  .map((t) => t.trim())
                  .filter(Boolean)
              )
            ).join(",")

            await db.contact.update({
              where: { id: existing.id },
              data: {
                firstName: firstName !== "Contact" ? firstName : existing.firstName,
                lastName: lastName || existing.lastName,
                tags: mergedTags,
              },
            })
            updated++
          } else {
            await db.contact.create({
              data: {
                agencyId,
                firstName,
                lastName,
                email,
                phone: rawPhone,
                tags,
                leadScore: 50,
              },
            })
            created++
          }
        } catch {
          failed++
        }
      }

      return { created, updated, failed, total: boundedRows.length }
    })

    await step.run("broadcast-import-complete", async () => {
      try {
        await pusherServer.trigger(`agency-${agencyId}`, "import-complete", results)
      } catch {}
    })

    return { success: true, ...results }
  }
)

/**
 * Scheduled Social Media Publisher Background Worker (Runs every 15 minutes)
 */
export const cronPublishScheduledSocialPosts = inngest.createFunction(
  {
    id: "cron-publish-scheduled-social-posts",
    triggers: { cron: "*/15 * * * *" },
  },
  async ({ step }) => {
    const publishedCount = await step.run("dispatch-due-social-posts", async () => {
      const now = new Date()
      const duePosts = await db.socialPost.findMany({
        where: {
          status: "scheduled",
          scheduledFor: { lte: now },
        },
        include: {
          account: true,
          agency: { select: { id: true, name: true } },
        },
        take: 50,
      })

      let count = 0
      for (const post of duePosts) {
        try {
          // Atomically claim the post so concurrent cron runs never double-publish
          const claimed = await db.socialPost.updateMany({
            where: { id: post.id, status: "scheduled" },
            data: { status: "publishing" },
          })
          if (claimed.count === 0) continue

          const result = await publishSocialPostInternal(post)
          if (!result.ok) {
            console.warn(`[Social Engine] Failed to publish post ${post.id}: ${result.error}`)
            await db.socialPost
              .updateMany({
                where: { id: post.id },
                data: { status: "failed" },
              })
              .catch(() => {})
            continue
          }

          await db.socialPost.updateMany({
            where: { id: post.id },
            data: {
              status: "published",
              publishedAt: now,
            },
          })

          try {
            await pusherServer.trigger(`agency-${post.agencyId}`, "social-post-published", {
              postId: post.id,
              platform: post.account.platform,
              publishedAt: now.toISOString(),
              externalPostId: result.externalPostId,
            })
          } catch {}

          count++
        } catch (err) {
          console.error(`[Social Engine] Failed to publish post ${post.id}:`, err)
          await db.socialPost
            .updateMany({
              where: { id: post.id },
              data: { status: "failed" },
            })
            .catch(() => {})
        }
      }

      return count
    })

    return { success: true, publishedCount }
  }
)

/**
 * Multi-Stage SaaS Dunning & Grace Period Engine (Runs daily at 8 AM)
 */
export const cronDailyDunningChecker = inngest.createFunction(
  {
    id: "cron-daily-dunning-checker",
    triggers: { cron: "0 8 * * *" },
  },
  async ({ step }) => {
    const summary = await step.run("process-dunning-stages", async () => {
      const pastDueAgencies = await db.agency.findMany({
        where: { status: "past_due" },
        include: {
          users: { where: { role: "Agency Owner" }, select: { id: true, email: true, name: true } },
        },
        take: 250,
      })

      let warned = 0
      let suspended = 0
      const now = Date.now()

      for (const agency of pastDueAgencies) {
        const daysPastDue = Math.floor(
          (now - new Date(agency.updatedAt).getTime()) / (1000 * 60 * 60 * 24)
        )

        if (daysPastDue >= 7) {
          await db.agency.update({
            where: { id: agency.id },
            data: { status: "suspended" },
          })
          suspended++
          console.log(`[Dunning Engine] Suspended agency ${agency.id} (${agency.name}) after 7 days past due`)
        } else {
          await db.notification
            .create({
              data: {
                agencyId: agency.id,
                type: "system",
                title: "Subscription Past Due",
                body: `Your subscription payment is ${daysPastDue || 1} day(s) overdue. Please update your billing method to avoid suspension.`,
                link: "/settings/billing",
              },
            })
            .catch(() => {})
          warned++
        }
      }

      return { totalPastDue: pastDueAgencies.length, warned, suspended }
    })

    return { success: true, ...summary }
  }
)

/**
 * 30-Day Trash Auto-Pruning Maintenance Worker (Runs 1st of every month)
 */
export const cronMonthlyTrashPruning = inngest.createFunction(
  {
    id: "cron-monthly-trash-pruning",
    triggers: { cron: "0 0 1 * *" },
  },
  async ({ step }) => {
    const pruned = await step.run("prune-expired-soft-deletes", async () => {
      const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)

      // Clean up RESTRICT-constrained Appointment rows tied to expired contacts before deleting contacts
      await db.appointment.deleteMany({
        where: { contact: { deletedAt: { lte: thirtyDaysAgo } } },
      })

      const contactsPruned = await db.contact.deleteMany({
        where: { deletedAt: { lte: thirtyDaysAgo } },
      })

      const dealsPruned = await db.deal.deleteMany({
        where: { deletedAt: { lte: thirtyDaysAgo } },
      })

      const workflowsPruned = await db.workflow.deleteMany({
        where: { deletedAt: { lte: thirtyDaysAgo } },
      })

      return {
        contacts: contactsPruned.count,
        deals: dealsPruned.count,
        workflows: workflowsPruned.count,
      }
    })

    return { success: true, pruned }
  }
)
