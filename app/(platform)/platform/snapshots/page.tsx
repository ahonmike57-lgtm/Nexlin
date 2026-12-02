import { getPlatformBlueprintSnapshots, getPlatformAgenciesList } from "@/app/actions/platform-admin"
import { SnapshotsClient } from "./SnapshotsClient"
import { ShieldAlert } from "lucide-react"

export default async function PlatformSnapshotsPage() {
  const [res, agencies] = await Promise.all([
    getPlatformBlueprintSnapshots(),
    getPlatformAgenciesList()
  ])

  if (!res.success || !res.data) {
    return (
      <div className="p-8 text-center">
        <ShieldAlert className="w-12 h-12 text-error mx-auto mb-3" />
        <h2 className="text-xl font-bold">Access Restricted</h2>
        <p className="text-sm text-text-secondary mt-1">
          Blueprint Snapshots are restricted to Platform Owners &amp; Developers.
        </p>
      </div>
    )
  }

  const { customSnapshots = [], blueprintTemplates = [] } = res.data

  const mappedCustom = customSnapshots.map((snap: any) => {
    const assets = Array.isArray(snap.assets) ? snap.assets : []
    return {
      id: snap.id,
      name: snap.name,
      industry: "Custom Blueprint",
      funnelsCount: assets.filter((a: any) => a.type === "funnel").length || 1,
      workflowsCount: assets.filter((a: any) => a.type === "workflow").length || 1,
      pipelinesCount: assets.filter((a: any) => a.type === "pipeline").length || 1,
      description: snap.description || "Custom platform blueprint snapshot",
      installsCount: 0,
      isOfficial: false,
    }
  })

  return (
    <div className="animate-in fade-in duration-300">
      <SnapshotsClient
        blueprints={[...mappedCustom, ...blueprintTemplates]}
        agencies={agencies}
      />
    </div>
  )
}
