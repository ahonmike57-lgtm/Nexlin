export const dynamic = "force-dynamic"

import Link from "next/link"
import { db } from "@/lib/db"
import { AnimatedOverview } from "@/components/platform/AnimatedOverview"

export default async function PlatformOverviewPage() {
  try {
    const [
      totalTenants,
      activeTenants,
      appInstalls,
      admins,
      recentAgencies,
      planTiersGroup,
      activeFeatureFlags,
      totalSnapshots,
      openTickets
    ] = await Promise.all([
      db.agency.count(),
      db.agency.count({ where: { status: "active" } }),
      db.tenantApp.count(),
      db.platformAdmin.count(),
      db.agency.findMany({
        take: 6,
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          name: true,
          subdomain: true,
          planTier: true,
          status: true,
          createdAt: true,
          users: {
            take: 1,
            select: { email: true, name: true }
          }
        }
      }),
      db.agency.groupBy({
        by: ['planTier'],
        _count: { id: true }
      }),
      db.featureFlag.count({ where: { isEnabledGlobal: true } }),
      db.snapshot.count(),
      db.ticket.count({ where: { status: "open" } })
    ])

    // Calculate Estimated MRR based on tier pricing
    // Basic: $97/mo, Pro: $297/mo, Enterprise: $497/mo
    const tierPricing: Record<string, number> = {
      basic: 97,
      pro: 297,
      enterprise: 497
    }

    let estimatedMRR = 0
    const tierCounts: Record<string, number> = { basic: 0, pro: 0, enterprise: 0 }

    planTiersGroup.forEach((item: any) => {
      const tier = (item.planTier || "basic").toLowerCase()
      tierCounts[tier] = (tierCounts[tier] || 0) + item._count.id
      estimatedMRR += (tierPricing[tier] || 97) * item._count.id
    })

    return (
      <AnimatedOverview
        data={{
          totalTenants,
          activeTenants,
          appInstalls,
          admins,
          estimatedMRR,
          tierCounts,
          recentAgencies,
          activeFeatureFlags,
          totalSnapshots,
          openTickets
        }}
      />
    )
  } catch (e) {
    console.error("PlatformOverviewPage error:", e)
    return (
      <div className="p-6 bg-bg-primary border border-border rounded-xl text-center space-y-3 max-w-md mx-auto mt-8">
        <h2 className="font-bold text-lg text-text-primary">Unable to load platform overview</h2>
        <p className="text-sm text-text-secondary">
          An unexpected error occurred while fetching tenant metrics.
        </p>
        <Link
          href="/platform/debug"
          className="inline-flex items-center justify-center px-4 py-2 rounded-lg bg-primary text-white text-sm font-medium hover:bg-primary-hover transition-colors"
        >
          Open System Logs
        </Link>
      </div>
    )
  }
}
