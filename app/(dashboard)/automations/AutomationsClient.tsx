"use client"

import { useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Search, Plus, Settings, Play, Pause, Sparkles, Wand2 } from "lucide-react"
import { createWorkflow, generateWorkflowFromPrompt } from "@/app/actions/automations"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog"
import { toast } from "sonner"

export default function AutomationsClient({ initialWorkflows, agencyId }: { initialWorkflows: any[], agencyId: string }) {
  const [isCreating, setIsCreating] = useState(false)
  const [searchTerm, setSearchTerm] = useState("")
  const [aiModalOpen, setAiModalOpen] = useState(false)
  const [aiPrompt, setAiPrompt] = useState("")
  const [isGenerating, setIsGenerating] = useState(false)
  const router = useRouter()

  const filtered = initialWorkflows.filter(w =>
    !searchTerm || w.name.toLowerCase().includes(searchTerm.toLowerCase())
  )

  const handleCreate = async () => {
    setIsCreating(true)
    const res = await createWorkflow("New Workflow")
    if (res.success && res.data) {
      router.push(`/automations/${res.data.id}`)
    } else {
      toast.error("error" in res ? res.error : "Failed to create workflow")
      setIsCreating(false)
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">Automations &amp; Workflows</h1>
          <p className="text-sm sm:text-base text-text-secondary">Build automated sequences to save time and convert leads.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" className="bg-primary/5 text-primary border-primary/20 hover:bg-primary/10 hover:text-primary" onClick={() => setAiModalOpen(true)}>
            <Sparkles className="w-4 h-4 mr-2" /> Generate with AI
          </Button>
          <Button type="button" onClick={handleCreate} disabled={isCreating}>
            <Plus className="w-4 h-4 mr-2" /> {isCreating ? "Creating..." : "Create Workflow"}
          </Button>
        </div>
      </div>

      <div className="flex items-center gap-4 py-4">
        <div className="relative w-full max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-secondary" />
          <input 
            type="text" 
            placeholder="Search workflows..." 
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-9 pr-4 py-2 bg-bg-secondary border border-border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary/50"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {filtered.map((workflow) => (
          <Link key={workflow.id} href={`/automations/${workflow.id}`}>
            <Card className="hover:shadow-md transition-shadow group cursor-pointer border border-border">
              <CardContent className="p-6">
                <div className="flex justify-between items-start mb-4">
                  <div className="flex-1 min-w-0">
                    <h3 className="font-semibold text-lg text-text-primary group-hover:text-primary transition-colors truncate">{workflow.name}</h3>
                    <p className="text-xs text-text-secondary mt-1">
                      {workflow.triggers?.length || 0} Triggers, {workflow.actions?.length || 0} Actions
                    </p>
                  </div>
                </div>
                
                <div className="flex items-center gap-2 pt-4 border-t border-border">
                  <Badge variant={workflow.status === 'active' ? 'success' : 'secondary'} className="px-2 py-0 flex items-center gap-1">
                    {workflow.status === 'active' ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
                    {workflow.status === 'active' ? 'Active' : 'Draft'}
                  </Badge>
                  <span className="text-xs font-medium text-text-secondary ml-auto flex items-center gap-1">
                    <Settings className="w-3 h-3" /> Configured
                  </span>
                </div>
              </CardContent>
            </Card>
          </Link>
        ))}

        <button
          type="button"
          disabled={isCreating}
          onClick={handleCreate}
          className="h-full border-2 border-dashed border-border bg-bg-secondary/50 hover:bg-primary/5 hover:border-primary/50 transition-colors cursor-pointer group flex flex-col items-center justify-center p-6 min-h-[160px] rounded-xl disabled:opacity-60"
        >
          <div className="w-12 h-12 rounded-full bg-bg-primary border border-border flex items-center justify-center mb-4 group-hover:scale-110 group-hover:border-primary/50 group-hover:text-primary transition-all">
            <Plus className="w-6 h-6" />
          </div>
          <h3 className="font-semibold text-text-primary group-hover:text-primary transition-colors">Create New Workflow</h3>
        </button>
      </div>

      {/* AI Generator Modal */}
      <Dialog open={aiModalOpen} onOpenChange={setAiModalOpen}>
        <DialogContent className="sm:max-w-[425px]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-primary" />
              AI Workflow Generator
            </DialogTitle>
            <DialogDescription>
              Describe the automation you want to build, and our AI will configure the triggers and actions for you instantly.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-4">
            <textarea
              className="w-full min-h-[120px] p-3 text-sm rounded-md border border-border bg-bg-secondary focus:outline-none focus:ring-2 focus:ring-primary resize-none"
              placeholder="e.g. When a deal is won, wait 1 hour, send a welcome SMS, and add a 'VIP' tag."
              value={aiPrompt}
              onChange={(e) => setAiPrompt(e.target.value)}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAiModalOpen(false)}>Cancel</Button>
            <Button 
              onClick={async () => {
                if (!aiPrompt.trim()) return;
                setIsGenerating(true);
                const res = await generateWorkflowFromPrompt(aiPrompt);
                if (res.success && res.data) {
                  router.push(`/automations/${res.data.id}`);
                } else {
                  toast.error('error' in res ? res.error : "Failed to generate workflow");
                  setIsGenerating(false);
                }
              }}
              disabled={isGenerating || !aiPrompt.trim()}
            >
              {isGenerating ? "Building..." : "Generate Sequence"} <Wand2 className="w-4 h-4 ml-2" />
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
