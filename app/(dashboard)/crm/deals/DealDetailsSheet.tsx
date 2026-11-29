"use client"

import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { X, Sparkles, Mail, Phone, DollarSign } from "lucide-react"
import { useEffect, useState } from "react"
import { generateDealInsights } from "@/app/actions/deals"

interface DealDetailsSheetProps {
  deal: any
  stages?: any[]
  onStageChange?: (dealId: string, newStageId: string) => Promise<void> | void
  onClose: () => void
}

export default function DealDetailsSheet({
  deal,
  stages = [],
  onStageChange,
  onClose,
}: DealDetailsSheetProps) {
  const [isGenerating, setIsGenerating] = useState(false)
  const [isUpdatingStage, setIsUpdatingStage] = useState(false)
  const [insights, setInsights] = useState<{
    winProbability?: number
    summary?: string
    nextAction?: string
  } | null>(null)
  const [error, setError] = useState("")

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose()
    }
    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [onClose])

  const handleGenerateInsights = async () => {
    setIsGenerating(true)
    setError("")
    const res = await generateDealInsights(deal.id)
    if (res.success && res.data) {
      setInsights(res.data)
    } else {
      setError("error" in res ? res.error : "Failed to generate insights.")
    }
    setIsGenerating(false)
  }

  const handleStageUpdate = async (targetStageId: string) => {
    if (!onStageChange || isUpdatingStage) return
    setIsUpdatingStage(true)
    try {
      await onStageChange(deal.id, targetStageId)
    } finally {
      setIsUpdatingStage(false)
    }
  }

  if (!deal) return null

  const contact = deal.contact || {}
  const wonStage =
    stages.find(
      (s: any) =>
        String(s.id || "").toLowerCase().includes("won") ||
        String(s.name || "").toLowerCase().includes("won")
    )?.id || "won"
  const lostStage =
    stages.find(
      (s: any) =>
        String(s.id || "").toLowerCase().includes("lost") ||
        String(s.name || "").toLowerCase().includes("lost")
    )?.id || "lost"

  const activeStageObj = stages.find((s: any) => s.id === deal.stage)

  return (
    <>
      <div className="fixed inset-0 bg-black/25 z-40" onClick={onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-label={`Deal details for ${deal.title}`}
        className="fixed top-0 right-0 h-full w-full max-w-[400px] bg-bg-primary border-l border-border z-50 shadow-2xl flex flex-col transform transition-transform animate-in slide-in-from-right duration-300"
      >
        {/* Header */}
        <div className="p-5 sm:p-6 border-b border-border flex justify-between items-start bg-bg-secondary/50 gap-3">
          <div className="min-w-0">
            <h2 className="text-lg sm:text-xl font-bold text-text-primary mb-1 truncate">{deal.title}</h2>
            <div className="flex items-center gap-2 sm:gap-3 text-sm text-text-secondary">
              <span className="flex items-center text-emerald-700 font-medium">
                <DollarSign className="w-4 h-4 mr-0.5" />
                {deal.value?.toLocaleString() || "0"}
              </span>
              <span>•</span>
              <Badge variant="outline" className="text-xs bg-bg-primary">
                {activeStageObj?.name || deal.stage}
              </Badge>
            </div>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={onClose}
            aria-label="Close deal details"
            className="shrink-0"
          >
            <X className="w-5 h-5 text-text-secondary" />
          </Button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-6">
          {/* Pipeline Stage Switcher */}
          {stages.length > 0 && onStageChange && (
            <div>
              <label htmlFor="deal-stage-select" className="block text-xs font-semibold text-text-secondary uppercase tracking-wider mb-2">
                Pipeline Stage
              </label>
              <select
                id="deal-stage-select"
                value={deal.stage}
                disabled={isUpdatingStage}
                onChange={(e) => handleStageUpdate(e.target.value)}
                className="flex h-10 w-full rounded-lg border border-border bg-bg-primary px-3 py-2 text-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-primary/50"
              >
                {stages.map((s: any) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </div>
          )}

          {/* Contact Info */}
          <div>
            <h3 className="text-xs font-semibold text-text-secondary uppercase tracking-wider mb-3">Contact Details</h3>
            <div className="bg-bg-secondary p-4 rounded-xl border border-border">
              <div className="flex items-center gap-3 mb-4">
                <div className="w-10 h-10 rounded-full bg-primary/10 text-primary flex items-center justify-center font-bold shrink-0">
                  {contact.firstName?.charAt(0) || "U"}
                </div>
                <div className="min-w-0">
                  <h4 className="font-medium text-text-primary truncate">{contact.firstName} {contact.lastName}</h4>
                  <p className="text-xs text-text-secondary truncate">{contact.company || "No Company"}</p>
                </div>
              </div>
              <div className="space-y-2 text-sm text-text-secondary">
                <div className="flex items-center gap-2">
                  <Mail className="w-4 h-4 shrink-0" />
                  <span className="truncate">{contact.email || "No email"}</span>
                </div>
                <div className="flex items-center gap-2">
                  <Phone className="w-4 h-4 shrink-0" />
                  <span>{contact.phone || "No phone"}</span>
                </div>
              </div>
            </div>
          </div>

          {/* AI Deal Insights */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-xs font-semibold text-text-secondary uppercase tracking-wider flex items-center gap-1">
                <Sparkles className="w-3 h-3 text-primary" /> AI Deal Insights
              </h3>
            </div>

            {!insights ? (
              <div className="bg-primary/5 border border-primary/20 rounded-xl p-6 text-center">
                <Sparkles className="w-8 h-8 text-primary mx-auto mb-3" />
                <h4 className="font-medium text-text-primary mb-2">Unlock AI Intelligence</h4>
                <p className="text-xs text-text-secondary mb-4 leading-relaxed">
                  Our AI will read through the entire unified inbox history for this contact and predict your chances of winning this deal.
                </p>
                <Button
                  type="button"
                  onClick={handleGenerateInsights}
                  disabled={isGenerating}
                  className="w-full"
                >
                  {isGenerating ? "Analyzing History..." : "Generate Insights"}
                </Button>
                {error && <p className="text-xs text-destructive mt-3">{error}</p>}
              </div>
            ) : (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div className="bg-bg-secondary border border-border rounded-xl p-4 text-center">
                    <p className="text-xs text-text-secondary mb-1">Win Probability</p>
                    <div className="text-3xl font-bold text-emerald-700 flex items-center justify-center">
                      {insights.winProbability}%
                    </div>
                  </div>
                  <div className="bg-bg-secondary border border-border rounded-xl p-4 text-center">
                    <p className="text-xs text-text-secondary mb-1">AI Confidence</p>
                    <div className="text-lg font-bold text-text-primary flex items-center justify-center mt-1">
                      High
                    </div>
                  </div>
                </div>

                <div className="bg-bg-secondary border border-border rounded-xl p-4">
                  <h4 className="text-sm font-semibold text-text-primary mb-2">Relationship Summary</h4>
                  <p className="text-sm text-text-secondary leading-relaxed">
                    {insights.summary}
                  </p>
                </div>

                <div className="bg-primary/5 border border-primary/20 rounded-xl p-4">
                  <h4 className="text-sm font-semibold text-primary mb-2 flex items-center gap-1">
                    <Sparkles className="w-4 h-4" /> Next Best Action
                  </h4>
                  <p className="text-sm text-text-primary font-medium leading-relaxed">
                    {insights.nextAction}
                  </p>
                </div>

                <Button type="button" variant="outline" className="w-full text-xs" onClick={handleGenerateInsights} disabled={isGenerating}>
                  {isGenerating ? "Refreshing..." : "Refresh Insights"}
                </Button>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-border bg-bg-secondary/50 flex gap-3">
          <Button
            type="button"
            variant="outline"
            disabled={isUpdatingStage || deal.stage === lostStage}
            onClick={() => handleStageUpdate(lostStage)}
            className="flex-1"
          >
            Mark as Lost
          </Button>
          <Button
            type="button"
            disabled={isUpdatingStage || deal.stage === wonStage}
            onClick={() => handleStageUpdate(wonStage)}
            className="flex-1 bg-emerald-700 hover:bg-emerald-800 text-white"
          >
            Mark as Won
          </Button>
        </div>
      </div>
    </>
  )
}
