"use client"

import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Settings2, Search, Clock, DollarSign, Flame, AlertTriangle, TrendingUp } from "lucide-react"
import { useState, useEffect } from "react"
import { updateDealStage } from "@/app/actions/deals"
import AddDealModal from "./AddDealModal"
import { useRouter } from "next/navigation"
import DealDetailsSheet from "./DealDetailsSheet"
import { triggerConfetti } from "@/lib/confetti"
import { toast } from "sonner"

const DEFAULT_STAGES = [
  { id: "lead", name: "New Lead", color: "bg-primary/20 text-primary border-primary/30" },
  { id: "contacted", name: "Contacted", color: "bg-amber-500/15 text-amber-700 border-amber-500/30" },
  { id: "meeting", name: "Meeting Scheduled", color: "bg-secondary/20 text-secondary border-secondary/30" },
  { id: "proposal", name: "Proposal Sent", color: "bg-blue-500/15 text-blue-700 border-blue-500/30" },
  { id: "won", name: "Closed Won", color: "bg-emerald-500/15 text-emerald-700 border-emerald-500/30" },
]

export default function DealsClient({
  initialDeals,
  contacts = [],
  pipelines = [],
}: {
  initialDeals: any[]
  contacts?: any[]
  pipelines?: any[]
}) {
  const [deals, setDeals] = useState(initialDeals)
  const [selectedPipelineId, setSelectedPipelineId] = useState<string>(pipelines[0]?.id || "default")
  const [selectedDeal, setSelectedDeal] = useState<any>(null)
  const [searchTerm, setSearchTerm] = useState("")
  const [healthFilter, setHealthFilter] = useState<"all" | "rotting" | "stale" | "healthy">("all")
  const [renderedAt] = useState(() => Date.now())
  const router = useRouter()

  useEffect(() => {
    setDeals(initialDeals)
  }, [initialDeals])

  const currentPipeline = pipelines.find((p) => p.id === selectedPipelineId)

  // Use dynamic stages if a pipeline is selected, otherwise fallback to default
  const stages = currentPipeline?.stages?.length > 0 ? currentPipeline.stages : DEFAULT_STAGES

  const handleStageChange = async (dealId: string, newStageId: string) => {
    const previousDeal = deals.find((d) => d.id === dealId)
    if (!previousDeal || previousDeal.stage === newStageId) return

    const targetStage = stages.find((s: any) => s.id === newStageId)
    const stageLabel = targetStage?.name || newStageId.replace(/_/g, " ")

    // Optimistic UI update
    const updatedAt = new Date()
    setDeals((prevDeals) =>
      prevDeals.map((deal) =>
        deal.id === dealId ? { ...deal, stage: newStageId, updatedAt } : deal
      )
    )
    setSelectedDeal((prev: any) =>
      prev && prev.id === dealId ? { ...prev, stage: newStageId, updatedAt } : prev
    )

    const res = await updateDealStage(dealId, newStageId)
    if (!res.success) {
      // Roll back optimistic state on server failure
      setDeals((prevDeals) =>
        prevDeals.map((deal) =>
          deal.id === dealId ? { ...deal, stage: previousDeal.stage, updatedAt: previousDeal.updatedAt } : deal
        )
      )
      setSelectedDeal((prev: any) =>
        prev && prev.id === dealId ? { ...prev, stage: previousDeal.stage, updatedAt: previousDeal.updatedAt } : prev
      )
      toast.error("error" in res ? res.error : "Failed to move deal")
      return
    }

    const undoAction = {
      label: "Undo",
      onClick: async () => {
        const undoRes = await updateDealStage(dealId, previousDeal.stage)
        if (!undoRes.success) {
          toast.error("error" in undoRes ? undoRes.error : "Failed to restore stage")
          return
        }
        setDeals((prev) =>
          prev.map((d) => (d.id === dealId ? { ...d, stage: previousDeal.stage } : d))
        )
        setSelectedDeal((prev: any) =>
          prev && prev.id === dealId ? { ...prev, stage: previousDeal.stage } : prev
        )
        toast.info("Deal stage restored")
      },
    }

    if (newStageId.toLowerCase().includes("won") || stageLabel.toLowerCase().includes("won")) {
      triggerConfetti()
      toast.success(`Deal moved to ${stageLabel}!`, { action: undoAction })
    } else {
      toast.success(`Deal moved to ${stageLabel}`, { action: undoAction })
    }
  }

  const handleDragStart = (e: React.DragEvent, dealId: string) => {
    e.dataTransfer.setData("dealId", dealId)
  }

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault()
  }

  const handleDrop = async (e: React.DragEvent, newStageId: string) => {
    e.preventDefault()
    const dealId = e.dataTransfer.getData("dealId")
    if (!dealId) return
    await handleStageChange(dealId, newStageId)
  }

  // Filter deals to only show ones in the current pipeline stages
  const currentStageIds = stages.map((s: any) => s.id)
  const pipelineDeals = deals.filter((d) => currentStageIds.includes(d.stage))

  const getDaysInStage = (d: any) =>
    Math.max(
      0,
      Math.floor((renderedAt - new Date(d.updatedAt || d.createdAt).getTime()) / (1000 * 60 * 60 * 24))
    )

  const q = searchTerm.trim().toLowerCase()
  const filteredDeals = pipelineDeals.filter((d) => {
    if (q) {
      const contactName = `${d.contact?.firstName || ""} ${d.contact?.lastName || ""}`.trim().toLowerCase()
      const company = (d.contact?.company || "").toLowerCase()
      const title = (d.title || "").toLowerCase()
      if (!title.includes(q) && !contactName.includes(q) && !company.includes(q)) {
        return false
      }
    }

    if (healthFilter !== "all") {
      const days = getDaysInStage(d)
      const isClosed = String(d.stage || "").toLowerCase() === "won" || String(d.stage || "").toLowerCase() === "lost"
      if (healthFilter === "rotting") return !isClosed && days >= 14
      if (healthFilter === "stale") return !isClosed && days >= 7 && days < 14
      if (healthFilter === "healthy") return isClosed || days < 7
    }
    return true
  })

  // Group filtered deals by stage
  const dealsByStage = filteredDeals.reduce((acc: Record<string, any[]>, deal: any) => {
    if (!acc[deal.stage]) acc[deal.stage] = []
    acc[deal.stage].push(deal)
    return acc
  }, {})

  const totalValue = filteredDeals.reduce((sum: number, deal: any) => sum + (deal.value || 0), 0)

  let rottingCount = 0
  let staleCount = 0
  let totalDays = 0

  pipelineDeals.forEach((d: any) => {
    const days = getDaysInStage(d)
    totalDays += days
    const st = String(d.stage || "").toLowerCase()
    if (st !== "won" && st !== "lost") {
      if (days >= 14) rottingCount++
      else if (days >= 7) staleCount++
    }
  })

  const avgVelocityDays = pipelineDeals.length > 0 ? Math.round(totalDays / pipelineDeals.length) : 0

  return (
    <div className="h-full flex flex-col space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">Sales Pipeline</h1>
          <p className="text-sm sm:text-base text-text-secondary">Drag and drop deals or click any card to update stages and velocity.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {pipelines.length > 0 && (
            <div className="w-full sm:w-[200px]">
              <select
                aria-label="Select pipeline"
                className="flex h-10 w-full items-center justify-between rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2"
                value={selectedPipelineId}
                onChange={(e) => setSelectedPipelineId(e.target.value)}
              >
                {pipelines.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
                <option value="default">Default (Legacy)</option>
              </select>
            </div>
          )}
          <Button type="button" variant="outline" onClick={() => router.push("/settings/pipelines")}>
            <Settings2 className="w-4 h-4 mr-2" /> Pipeline Settings
          </Button>
          <AddDealModal contacts={contacts} stages={stages} />
        </div>
      </div>

      {/* Velocity Intelligence Stats Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 bg-bg-primary border border-border rounded-xl p-3 shadow-sm">
        <div className="flex items-center gap-3 px-3 py-1">
          <div className="p-2 rounded-lg bg-primary/10 text-primary">
            <DollarSign className="w-4 h-4" />
          </div>
          <div>
            <p className="text-xs text-text-secondary">Visible Pipeline Value</p>
            <p className="text-sm font-bold text-text-primary">${totalValue.toLocaleString()}</p>
          </div>
        </div>

        <div className="flex items-center gap-3 px-3 py-1 border-t sm:border-t-0 lg:border-l border-border">
          <div className="p-2 rounded-lg bg-blue-500/10 text-blue-600">
            <TrendingUp className="w-4 h-4" />
          </div>
          <div>
            <p className="text-xs text-text-secondary">Avg Stage Velocity</p>
            <p className="text-sm font-bold text-text-primary">{avgVelocityDays} days</p>
          </div>
        </div>

        <div className="flex items-center gap-3 px-3 py-1 border-t lg:border-t-0 lg:border-l border-border">
          <div className="p-2 rounded-lg bg-amber-500/10 text-amber-600">
            <Clock className="w-4 h-4" />
          </div>
          <div>
            <p className="text-xs text-text-secondary">Stale Deals (&gt;7d)</p>
            <p className="text-sm font-bold text-amber-600">{staleCount}</p>
          </div>
        </div>

        <div className="flex items-center gap-3 px-3 py-1 border-t lg:border-t-0 lg:border-l border-border">
          <div className={`p-2 rounded-lg ${rottingCount > 0 ? "bg-red-500/10 text-red-600 animate-pulse" : "bg-emerald-500/10 text-emerald-700"}`}>
            <AlertTriangle className="w-4 h-4" />
          </div>
          <div>
            <p className="text-xs text-text-secondary">Rotting Deals (&gt;14d)</p>
            <p className={`text-sm font-bold ${rottingCount > 0 ? "text-red-600" : "text-emerald-700"}`}>
              {rottingCount} {rottingCount > 0 ? "Alerts" : "Healthy"}
            </p>
          </div>
        </div>
      </div>

      {/* Filters Toolbar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
        <div className="relative w-full sm:max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-secondary" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search deals by title or contact..."
            className="w-full pl-9 pr-4 py-2 bg-bg-primary border border-border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary/50"
          />
        </div>
        <select
          aria-label="Filter deals by health"
          value={healthFilter}
          onChange={(e) => setHealthFilter(e.target.value as any)}
          className="h-10 px-3 bg-bg-primary border border-border rounded-lg text-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-primary/50 w-full sm:w-auto"
        >
          <option value="all">All Health States</option>
          <option value="rotting">Rotting (&gt;14d)</option>
          <option value="stale">Stale (7–13d)</option>
          <option value="healthy">Healthy (&lt;7d)</option>
        </select>
      </div>

      {/* Kanban Board */}
      <div className="flex-1 flex gap-4 sm:gap-6 overflow-x-auto pb-4">
        {stages.map((stage: any) => {
          const stageDeals = dealsByStage[stage.id] || []
          const stageTotal = stageDeals.reduce((sum: number, d: any) => sum + (d.value || 0), 0)

          return (
            <div
              key={stage.id}
              className="min-w-[280px] sm:min-w-[300px] w-[280px] sm:w-[300px] flex flex-col shrink-0"
              onDragOver={handleDragOver}
              onDrop={(e) => handleDrop(e, stage.id)}
            >
              <div className="flex items-center justify-between mb-3 px-1">
                <div className="flex items-center gap-2 min-w-0">
                  <h3 className="font-semibold text-sm truncate">{stage.name}</h3>
                  <Badge className={`text-xs font-semibold px-2 py-0 border ${stage.color || "bg-slate-100 text-slate-800 border-slate-200"}`}>
                    {stageDeals.length}
                  </Badge>
                </div>
                <span className="text-xs font-medium text-text-secondary shrink-0">
                  ${stageTotal.toLocaleString()}
                </span>
              </div>

              <div className="flex-1 flex flex-col gap-3 bg-bg-primary/50 p-2 rounded-xl border border-border/50 overflow-y-auto">
                {stageDeals.length === 0 ? (
                  <div className="flex-1 min-h-[120px] border border-dashed border-border/80 rounded-lg flex items-center justify-center p-4 text-center text-xs text-text-secondary">
                    Drop a deal here
                  </div>
                ) : (
                  stageDeals.map((deal: any) => {
                    const daysInStage = getDaysInStage(deal)
                    const isClosed = String(stage.id).toLowerCase() === "won" || String(stage.id).toLowerCase() === "lost"
                    const isRotting = daysInStage >= 14 && !isClosed
                    const isStale = daysInStage >= 7 && !isRotting && !isClosed

                    return (
                      <div
                        key={deal.id}
                        className={`bg-bg-primary p-4 rounded-lg border shadow-sm hover:shadow-md transition-all cursor-grab active:cursor-grabbing group relative ${
                          isRotting
                            ? "border-red-500/50 bg-red-500/[0.02]"
                            : isStale
                              ? "border-amber-500/40"
                              : "border-border"
                        }`}
                        draggable
                        onDragStart={(e) => handleDragStart(e, deal.id)}
                        onClick={() => setSelectedDeal(deal)}
                      >
                        <div className="relative z-10 flex justify-between items-start mb-1.5">
                          <h4 className="font-semibold text-sm text-text-primary group-hover:text-primary transition-colors">
                            {deal.title}
                          </h4>
                        </div>

                        <p className="text-xs text-text-secondary mb-2">
                          {deal.contact?.company || deal.contact?.firstName || "No Contact"}
                        </p>

                        {/* Deal Rotting Alert Badge */}
                        {isRotting && (
                          <div className="flex items-center gap-1.5 px-2 py-1 rounded bg-red-500/10 text-red-600 text-[11px] font-semibold mb-2 border border-red-500/20">
                            <AlertTriangle className="w-3 h-3" />
                            <span>Rotting: {daysInStage} days in stage</span>
                          </div>
                        )}

                        {isStale && (
                          <div className="flex items-center gap-1.5 px-2 py-1 rounded bg-amber-500/10 text-amber-700 text-[11px] font-semibold mb-2 border border-amber-500/20">
                            <Clock className="w-3 h-3" />
                            <span>Stale: {daysInStage} days in stage</span>
                          </div>
                        )}

                        {deal.contact && (
                          <div className="flex items-center gap-1 mb-3">
                            <Flame className={`w-3 h-3 ${deal.contact.leadScore >= 80 ? "text-red-500" : deal.contact.leadScore >= 50 ? "text-orange-500" : "text-blue-500"}`} />
                            <div className="w-full h-1 bg-bg-secondary rounded-full overflow-hidden">
                              <div
                                className={`h-full ${deal.contact.leadScore >= 80 ? "bg-red-500" : deal.contact.leadScore >= 50 ? "bg-orange-500" : "bg-blue-500"}`}
                                style={{ width: `${Math.min(deal.contact.leadScore || 0, 100)}%` }}
                              />
                            </div>
                          </div>
                        )}

                        <div className="flex items-center justify-between pt-3 border-t border-border">
                          <div className="flex items-center text-xs font-medium text-text-primary">
                            <DollarSign className="w-3 h-3 text-emerald-600 mr-1" />
                            {deal.value?.toLocaleString() || "0"}
                          </div>
                          <div className="flex items-center text-xs text-text-secondary">
                            <Clock className="w-3 h-3 mr-1" />
                            {daysInStage}d
                          </div>
                        </div>
                      </div>
                    )
                  })
                )}
              </div>
            </div>
          )
        })}
      </div>

      {selectedDeal && (
        <DealDetailsSheet
          deal={selectedDeal}
          stages={stages}
          onStageChange={handleStageChange}
          onClose={() => setSelectedDeal(null)}
        />
      )}
    </div>
  )
}
