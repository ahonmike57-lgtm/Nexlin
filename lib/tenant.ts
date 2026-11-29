import { db } from "@/lib/db"
import { requireTenantAuth, type TenantRole } from "@/lib/permissions"

/**
 * Models carrying an `agencyId` column. Queries against these are automatically
 * constrained to the caller's agency by `tenantDb()`. Models absent from this
 * set pass through unscoped — keep it in sync with prisma/schema.prisma.
 */
const AGENCY_SCOPED_MODELS = new Set([
  "SubAgency", "User", "Contact", "Deal", "Pipeline", "Subscription", "Funnel",
  "Conversation", "Campaign", "Workflow", "Appointment", "PhoneNumber",
  "PortRequest", "Ticket", "KnowledgeArticle", "VoiceAgent", "SocialAccount",
  "SocialPost", "AdCampaign", "Review", "ReviewRequest", "Form", "FormSubmission",
  "MediaFile", "Webhook", "McpConnection", "TenantApp", "Snapshot", "BillingWallet",
  "RebillingMarkup", "Affiliate", "AiSettings", "ImpersonationLog", "ApiKey",
  "WebhookDelivery", "ForgeSite", "SuppressionList", "Notification",
])

const SOFT_DELETE_MODELS = new Set(["Contact", "Deal", "Workflow"])

// Operations whose `where` is a unique selector — agencyId cannot be merged in,
// so reads are verified after the fact and writes are refused.
const UNIQUE_READS = new Set(["findUnique", "findUniqueOrThrow"])
const UNIQUE_WRITES = new Set(["update", "delete"])

// Operations that accept a general `where` filter.
const FILTERABLE = new Set([
  "findFirst", "findFirstOrThrow", "findMany", "count", "aggregate", "groupBy",
  "updateMany", "deleteMany",
])

/**
 * A Prisma client locked to a single agency with automatic soft-delete filtering.
 *
 * Every filterable query gains `where.agencyId`, and every create gains
 * `data.agencyId`. Soft-deletable models automatically filter `deletedAt: null`.
 */
export function tenantDb(agencyId: string) {
  return db.$extends({
    query: {
      $allModels: {
        async $allOperations({ model, operation, args, query }: any) {
          if (!AGENCY_SCOPED_MODELS.has(model)) {
            return query(args)
          }

          const isSoftDelete = SOFT_DELETE_MODELS.has(model)
          const softDeleteFilter = isSoftDelete && args?.where?.deletedAt === undefined ? { deletedAt: null } : {}

          if (FILTERABLE.has(operation)) {
            const nextArgs: any = {
              ...args,
              where: {
                ...(args?.where ?? {}),
                agencyId,
                ...softDeleteFilter,
              },
            }
            if (operation === "updateMany" && args?.data && typeof args.data === "object") {
              const cleanData = { ...args.data }
              delete cleanData.agencyId
              nextArgs.data = cleanData
            }
            return query(nextArgs)
          }

          if (operation === "create") {
            return query({ ...args, data: { ...(args?.data ?? {}), agencyId } })
          }

          if (operation === "createMany" || operation === "createManyAndReturn") {
            const data = Array.isArray(args?.data) ? args.data : [args?.data]
            return query({ ...args, data: data.map((d: any) => ({ ...d, agencyId })) })
          }

          if (UNIQUE_READS.has(operation)) {
            const hadExplicitSelect = Boolean(args?.select && typeof args.select === "object")
            const addedAgencyId = hadExplicitSelect && !args.select.agencyId
            const addedDeletedAt = hadExplicitSelect && isSoftDelete && !args.select.deletedAt
            const nextArgs = hadExplicitSelect
              ? {
                  ...args,
                  select: {
                    ...args.select,
                    ...(addedAgencyId ? { agencyId: true } : {}),
                    ...(addedDeletedAt ? { deletedAt: true } : {}),
                  },
                }
              : args

            const result = await query(nextArgs)
            const hiddenByTenant = Boolean(result && result.agencyId !== agencyId)
            const hiddenBySoftDelete = Boolean(
              result && isSoftDelete && result.deletedAt && args?.where?.deletedAt === undefined
            )

            if (!result || hiddenByTenant || hiddenBySoftDelete) {
              if (operation === "findUniqueOrThrow") {
                throw new Error("Record not found")
              }
              return null
            }

            if (hadExplicitSelect && result && typeof result === "object") {
              if (addedAgencyId) delete result.agencyId
              if (addedDeletedAt) delete result.deletedAt
            }
            return result
          }

          if (UNIQUE_WRITES.has(operation)) {
            throw new Error(
              `tenantDb: "${operation}" on ${model} cannot be tenant-scoped safely. ` +
              `Use ${operation}Many with a where clause instead.`
            )
          }

          if (operation === "upsert") {
            const cleanUpdate =
              args?.update && typeof args.update === "object" ? { ...args.update } : args?.update
            if (cleanUpdate && typeof cleanUpdate === "object") {
              delete cleanUpdate.agencyId
            }
            return query({
              ...args,
              where: {
                ...(args?.where ?? {}),
                agencyId,
                ...softDeleteFilter,
              },
              create: { ...(args?.create ?? {}), agencyId },
              update: cleanUpdate,
            })
          }

          return query(args)
        },
      },
    },
  })
}

export interface TenantContext {
  /** Prisma client pre-scoped to this agency. Prefer it over the raw `db`. */
  db: ReturnType<typeof tenantDb>
  agencyId: string
  userId: string
  userRole: string
  isTenantAdmin: boolean
  isReadOnly: boolean
  isImpersonating: boolean
}

export type ActionResult<T> =
  | { success: true; data: T }
  | { success: false; error: string }

/**
 * Wraps a server action so it only ever runs for an authenticated tenant user.
 *
 * Server actions compile to public HTTP endpoints — anything not wrapped in an
 * authorization check is callable by anyone who reads the client bundle.
 *
 *   export const listDeals = withAgency(async ({ db }) =>
 *     db.deal.findMany({ orderBy: { createdAt: "desc" } })
 *   )
 */
export function withAgency<TArgs extends any[], TResult>(
  handler: (ctx: TenantContext, ...args: TArgs) => Promise<TResult>,
  options: { role?: TenantRole } = {}
) {
  return async (...args: TArgs): Promise<ActionResult<TResult>> => {
    const auth = await requireTenantAuth(options.role ?? "user")

    if (!auth.authorized) {
      return { success: false, error: auth.error }
    }

    try {
      const data = await handler(
        {
          db: tenantDb(auth.agencyId),
          agencyId: auth.agencyId,
          userId: auth.userId,
          userRole: auth.userRole,
          isTenantAdmin: auth.isTenantAdmin,
          isReadOnly: auth.isReadOnly,
          isImpersonating: auth.isImpersonating,
        },
        ...args
      )
      return { success: true, data }
    } catch (error: any) {
      // Log internally; mask sensitive database/Prisma errors
      console.error("Action error:", error)
      const msg = error?.message || ""
      const isSensitive =
        msg.toLowerCase().includes("prisma") ||
        msg.toLowerCase().includes("database") ||
        msg.toLowerCase().includes("sql")
      return { success: false, error: isSensitive || !msg ? "Request failed" : msg }
    }
  }
}
