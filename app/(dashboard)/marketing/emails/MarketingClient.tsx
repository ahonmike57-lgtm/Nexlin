"use client"

import { useState, useMemo } from "react"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import {
  Mail, Plus, Eye, MoreVertical,
  Sparkles, TrendingUp, Image as ImageIcon, Edit, Send,
  MessageSquare, Loader2, CheckCircle, Tag
} from "lucide-react"
import { AreaChart, Area, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts"
import { createCampaign, sendCampaign, sendSmsBroadcast } from "@/app/actions/marketing"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import CampaignEditorModal from "./CampaignEditorModal"

const EMAIL_TEMPLATES = [
  {
    id: "product-launch",
    name: "Product Launch",
    category: "Announcement",
    color: "bg-primary/15 text-primary",
    subject: "Introducing Our Latest Release — Built for Faster Growth",
    previewText: "See what is new and claim early-access onboarding.",
    content: "<p>Hi {{contact.firstName}},</p><p>We are excited to introduce our newest release designed to help your team close deals faster with zero extra manual setup.</p><p>Book a 15-minute walkthrough today to lock in early-access perks.</p><p>Best regards,<br/>The Team</p>",
  },
  {
    id: "welcome-series",
    name: "Welcome Series",
    category: "Onboarding",
    color: "bg-emerald-500/15 text-emerald-700",
    subject: "Welcome aboard, {{contact.firstName}} — Here is how to start",
    previewText: "Your quick-start checklist for the first 48 hours.",
    content: "<p>Hi {{contact.firstName}},</p><p>Welcome aboard! Over the next few days, we will share the fastest ways to launch your first campaign and track results in real time.</p><p>Reply directly to this email anytime if you need a hand getting set up.</p>",
  },
  {
    id: "monthly-digest",
    name: "Monthly Digest",
    category: "Newsletter",
    color: "bg-amber-500/15 text-amber-700",
    subject: "Monthly Insights: Highlights, Benchmarks & Playbooks",
    previewText: "Top lessons and workflows from the past month.",
    content: "<p>Hi {{contact.firstName}},</p><p>Here are this month&apos;s top insights, customer wins, and step-by-step playbooks you can deploy right away.</p><p>Read the full breakdown inside your portal or reply to chat with our team.</p>",
  },
  {
    id: "flash-sale",
    name: "Flash Sale",
    category: "Promotion",
    color: "bg-red-500/15 text-red-600",
    subject: "48-Hour Window: Upgrade & Save on Your Plan",
    previewText: "Limited-time partner pricing ends soon.",
    content: "<p>Hi {{contact.firstName}},</p><p>For the next 48 hours, existing partners can lock in priority onboarding and bonus automation credits when upgrading.</p><p>Reply or click through before the window closes.</p>",
  },
]

const SMS_CHAR_LIMIT = 160

export default function MarketingClient({ initialCampaigns, agencyId }: { initialCampaigns: any[], agencyId: string }) {
  const [activeTab, setActiveTab] = useState("campaigns")
  const [isCreating, setIsCreating] = useState(false)
  const [campaigns, setCampaigns] = useState<any[]>(initialCampaigns)
  const [editingCampaign, setEditingCampaign] = useState<any | null>(null)
  const [previewTemplate, setPreviewTemplate] = useState<(typeof EMAIL_TEMPLATES)[number] | null>(null)

  // Per-row send state
  const [sendingId, setSendingId] = useState<string | null>(null)
  const [confirmSendId, setConfirmSendId] = useState<string | null>(null)

  // SMS Broadcast
  const [smsMessage, setSmsMessage] = useState("")
  const [smsTagFilter, setSmsTagFilter] = useState("")
  const [isSendingBlast, setIsSendingBlast] = useState(false)
  const [blastResult, setBlastResult] = useState<{ sent: number; failed: number; total: number } | null>(null)

  const router = useRouter()

  const analyticsData = useMemo(() => {
    const monthMap: Record<string, { month: string; campaigns: number; opens: number }> = {}
    campaigns.forEach((c) => {
      const month = new Date(c.createdAt).toLocaleString("default", { month: "short" })
      if (!monthMap[month]) monthMap[month] = { month, campaigns: 0, opens: 0 }
      monthMap[month].campaigns += 1
      monthMap[month].opens += c.opens || 0
    })
    const months = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"]
    return months.map(m => monthMap[m] || { month: m, campaigns: 0, opens: 0 })
  }, [campaigns])

  const handleCreate = async () => {
    setIsCreating(true)
    const res = await createCampaign(agencyId, "Untitled Campaign")
    if (res.success && res.data) {
      setCampaigns(prev => [res.data, ...prev])
      setEditingCampaign(res.data)
      toast.success("Campaign created! Add your subject and content below.")
    } else {
      toast.error("Failed to create campaign")
    }
    setIsCreating(false)
  }

  const handleUseTemplate = async (template: (typeof EMAIL_TEMPLATES)[number]) => {
    setIsCreating(true)
    const res = await createCampaign(agencyId, template.name)
    if (res.success && res.data) {
      const prefilled = {
        ...res.data,
        name: template.name,
        subject: template.subject,
        content: template.content,
      }
      setCampaigns((prev) => [prefilled, ...prev])
      setPreviewTemplate(null)
      setEditingCampaign(prefilled)
      toast.success(`Loaded "${template.name}" template — save when ready`)
    } else {
      toast.error("Failed to create campaign from template")
    }
    setIsCreating(false)
  }

  const handleSend = async (campaignId: string) => {
    setSendingId(campaignId)
    setConfirmSendId(null)
    const res = await sendCampaign(campaignId)
    if (res.success) {
      toast.success(`Sent to ${(res as any).count ?? 0} contacts!`)
      setCampaigns(prev => prev.map(c => c.id === campaignId ? { ...c, status: "completed" } : c))
    } else {
      toast.error(res.error || "Failed to send")
    }
    setSendingId(null)
  }

  const handleSendBlast = async () => {
    if (!smsMessage.trim()) {
      toast.error("Please write a message first")
      return
    }
    setIsSendingBlast(true)
    setBlastResult(null)
    const res = await sendSmsBroadcast(agencyId, smsMessage, smsTagFilter || undefined)
    if (res.success) {
      setBlastResult({ sent: (res as any).sent, failed: (res as any).failed, total: (res as any).total })
      toast.success(`SMS Blast sent! ${(res as any).sent} delivered, ${(res as any).failed} failed.`)
      setSmsMessage("")
      setSmsTagFilter("")
    } else {
      toast.error(res.error || "SMS broadcast failed")
    }
    setIsSendingBlast(false)
  }

  const tabs = [
    { id: "campaigns", label: "Email Campaigns", icon: Mail },
    { id: "sms", label: "SMS Broadcasts", icon: MessageSquare },
    { id: "templates", label: "Templates", icon: ImageIcon },
    { id: "analytics", label: "Analytics", icon: TrendingUp },
  ]

  return (
    <div className="space-y-6">
      {editingCampaign && (
        <CampaignEditorModal
          campaign={editingCampaign}
          onClose={() => setEditingCampaign(null)}
          onSaved={() => router.refresh()}
        />
      )}

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">Marketing</h1>
          <p className="text-sm sm:text-base text-text-secondary">Create, send, and analyze your email &amp; SMS campaigns.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/marketing/emails/builder">
            <Button type="button" variant="outline">
              <Edit className="w-4 h-4 mr-2" /> Visual Drag Builder
            </Button>
          </Link>
          <Button type="button" onClick={handleCreate} disabled={isCreating}>
            {isCreating ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Plus className="w-4 h-4 mr-2" />}
            {isCreating ? "Creating..." : "New Campaign"}
          </Button>
        </div>
      </div>

      <div className="flex border-b border-border gap-1 overflow-x-auto whitespace-nowrap">
        {tabs.map(tab => (
          <button
            type="button"
            key={tab.id}
            className={`flex items-center gap-2 px-4 sm:px-5 py-3 font-medium text-sm border-b-2 transition-colors shrink-0 ${
              activeTab === tab.id
                ? "border-primary text-primary"
                : "border-transparent text-text-secondary hover:text-text-primary"
            }`}
            onClick={() => setActiveTab(tab.id)}
          >
            <tab.icon className="w-4 h-4" />
            {tab.label}
          </button>
        ))}
      </div>

      {/* ── Email Campaigns Tab ── */}
      {activeTab === "campaigns" && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <Card><CardContent className="p-5"><div className="flex justify-between mb-1"><span className="text-xs text-text-secondary">Total Campaigns</span><Mail className="w-4 h-4 text-primary" /></div><div className="text-3xl font-bold">{campaigns.length}</div></CardContent></Card>
            <Card><CardContent className="p-5"><div className="flex justify-between mb-1"><span className="text-xs text-text-secondary">Active</span><CheckCircle className="w-4 h-4 text-success" /></div><div className="text-3xl font-bold">{campaigns.filter(c => c.status === "active" || c.status === "completed").length}</div></CardContent></Card>
            <Card><CardContent className="p-5"><div className="flex justify-between mb-1"><span className="text-xs text-text-secondary">Sent Rate</span><Eye className="w-4 h-4 text-warning" /></div><div className="text-3xl font-bold">{campaigns.length > 0 ? `${Math.round((campaigns.filter(c => c.status === "completed").length / campaigns.length) * 100)}%` : "—"}</div></CardContent></Card>
            <Card className="bg-primary text-white border-none"><CardContent className="p-5">
              <h3 className="text-sm font-medium text-white/80 mb-1 flex items-center gap-2"><Sparkles className="w-4 h-4" />AI Optimization</h3>
              <p className="text-xs mb-3 text-white/70">Create a campaign and use AI to write the body.</p>
              <button onClick={handleCreate} className="bg-white text-primary text-xs font-semibold px-3 py-1.5 rounded-md hover:bg-white/90 transition-colors">
                Generate Campaign
              </button>
            </CardContent></Card>
          </div>

          <Card>
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="text-xs text-text-secondary uppercase bg-bg-secondary border-b border-border">
                  <tr>
                    <th className="px-6 py-4 font-medium">Campaign Name</th>
                    <th className="px-6 py-4 font-medium">Status</th>
                    <th className="px-6 py-4 font-medium">Subject</th>
                    <th className="px-6 py-4 font-medium">Date</th>
                    <th className="px-6 py-4 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {campaigns.map((campaign) => (
                    <tr key={campaign.id} className="border-b border-border hover:bg-bg-secondary/50 transition-colors">
                      <td className="px-6 py-4 font-semibold text-text-primary">{campaign.name}</td>
                      <td className="px-6 py-4">
                        <Badge variant={
                          campaign.status === "completed" ? "success" :
                          campaign.status === "active" ? "success" :
                          campaign.status === "scheduled" ? "warning" :
                          "secondary"
                        }>
                          {campaign.status}
                        </Badge>
                      </td>
                      <td className="px-6 py-4 text-text-secondary truncate max-w-[200px]">
                        {campaign.subject && campaign.subject !== "New Campaign Subject" ? campaign.subject : <span className="italic text-text-secondary/50">No subject</span>}
                      </td>
                      <td suppressHydrationWarning className="px-6 py-4 text-text-secondary">{new Date(campaign.createdAt).toLocaleDateString()}</td>
                      <td className="px-6 py-4">
                        <div className="flex items-center justify-end gap-2">
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-8 text-xs gap-1.5"
                            onClick={() => setEditingCampaign(campaign)}
                          >
                            <Edit className="w-3.5 h-3.5" /> Edit
                          </Button>

                          {campaign.status === "completed" ? (
                            <Badge variant="success" className="text-xs">Sent</Badge>
                          ) : confirmSendId === campaign.id ? (
                            <div className="flex items-center gap-1">
                              <Button size="sm" className="h-7 text-xs" onClick={() => handleSend(campaign.id)} disabled={!!sendingId}>
                                {sendingId === campaign.id ? <Loader2 className="w-3 h-3 animate-spin" /> : "Confirm"}
                              </Button>
                              <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => setConfirmSendId(null)}>Cancel</Button>
                            </div>
                          ) : (
                            <Button
                              size="sm"
                              className="h-8 text-xs gap-1.5"
                              onClick={() => setConfirmSendId(campaign.id)}
                              disabled={!!sendingId}
                            >
                              <Send className="w-3.5 h-3.5" /> Send
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                  {campaigns.length === 0 && (
                    <tr>
                      <td colSpan={5} className="px-6 py-12 text-center text-text-secondary">
                        <Mail className="w-8 h-8 mx-auto mb-3 text-border" />
                        <p className="font-medium">No campaigns yet</p>
                        <p className="text-xs mt-1">Click &ldquo;New Campaign&rdquo; to get started.</p>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {/* ── SMS Broadcasts Tab ── */}
      {activeTab === "sms" && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Composer */}
          <div className="lg:col-span-2 space-y-4">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base flex items-center gap-2">
                  <MessageSquare className="w-5 h-5 text-primary" />
                  Compose SMS Broadcast
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div>
                  <label className="text-sm font-medium mb-2 block flex items-center gap-2">
                    <Tag className="w-4 h-4 text-text-secondary" /> Filter by Tag (Optional)
                  </label>
                  <input
                    value={smsTagFilter}
                    onChange={(e) => setSmsTagFilter(e.target.value)}
                    placeholder="e.g. 'hot-lead', 'vip-client' — leave empty to send to all"
                    className="w-full text-sm bg-bg-secondary border border-border rounded-lg px-3 py-2 focus:outline-none focus:ring-1 focus:ring-primary"
                  />
                  <p className="text-xs text-text-secondary mt-1">Only contacts with this tag and a phone number will receive the SMS.</p>
                </div>
                <div>
                  <div className="flex justify-between items-center mb-2">
                    <label className="text-sm font-medium flex items-center gap-2">
                      <MessageSquare className="w-4 h-4 text-text-secondary" /> Message
                    </label>
                    <span className={`text-xs ${smsMessage.length > SMS_CHAR_LIMIT ? "text-error font-bold" : "text-text-secondary"}`}>
                      {smsMessage.length}/{SMS_CHAR_LIMIT}
                    </span>
                  </div>
                  <textarea
                    value={smsMessage}
                    onChange={(e) => setSmsMessage(e.target.value)}
                    rows={5}
                    placeholder="Hey {{first_name}}, we have an exclusive offer just for you! Reply STOP to unsubscribe."
                    className="w-full text-sm bg-bg-secondary border border-border rounded-lg px-3 py-2 focus:outline-none focus:ring-1 focus:ring-primary resize-none"
                  />
                  <p className="text-xs text-text-secondary mt-1">
                    Use <code className="bg-bg-secondary px-1 rounded">{"{{first_name}}"}</code> to personalize. Messages over {SMS_CHAR_LIMIT} chars may be split.
                  </p>
                </div>

                {blastResult && (
                  <div className="flex items-center gap-4 p-4 bg-success/10 border border-success/30 rounded-xl text-sm">
                    <CheckCircle className="w-5 h-5 text-success shrink-0" />
                    <div>
                      <p className="font-semibold text-success">Blast sent successfully!</p>
                      <p className="text-text-secondary text-xs">{blastResult.sent} delivered · {blastResult.failed} failed · {blastResult.total} total contacts</p>
                    </div>
                  </div>
                )}

                <div className="flex justify-end gap-3 pt-2">
                  <Button
                    onClick={handleSendBlast}
                    disabled={isSendingBlast || !smsMessage.trim()}
                    className="gap-2"
                  >
                    {isSendingBlast ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                    {isSendingBlast ? "Sending..." : "Send SMS Blast"}
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Info panel */}
          <div className="space-y-4">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-sm">📱 SMS Best Practices</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-sm text-text-secondary">
                <p>• Keep messages under 160 characters for a single SMS segment.</p>
                <p>• Always include an opt-out option: <em>"Reply STOP to unsubscribe"</em>.</p>
                <p>• Personalize with <code className="bg-bg-secondary px-1 rounded text-xs">{"{{first_name}}"}</code> to boost response rates by up to 26%.</p>
                <p>• Send between 9AM–8PM in the recipient&apos;s local time.</p>
                <p>• Use a tag filter to micro-target specific segments.</p>
              </CardContent>
            </Card>
            <Card className="bg-primary/5 border-primary/20">
              <CardContent className="p-4 text-sm">
                <p className="font-semibold text-text-primary mb-1 flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-primary" /> Live Delivery
                </p>
                <p className="text-text-secondary text-xs">Ensure <code className="bg-bg-secondary px-1 rounded">TWILIO_ACCOUNT_SID</code>, <code className="bg-bg-secondary px-1 rounded">TWILIO_AUTH_TOKEN</code>, and an agency phone number (or <code className="bg-bg-secondary px-1 rounded">TWILIO_PHONE_NUMBER</code>) are configured for live SMS delivery.</p>
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      {/* ── Templates Tab ── */}
      {activeTab === "templates" && (
        <>
          <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-4 gap-6">
            <Link
              href="/marketing/emails/builder"
              className="h-[300px] border-2 border-dashed border-border bg-bg-secondary/50 hover:bg-primary/5 hover:border-primary/50 transition-colors cursor-pointer group flex flex-col items-center justify-center rounded-xl"
            >
              <div className="w-12 h-12 rounded-full bg-bg-primary border border-border flex items-center justify-center mb-4 group-hover:scale-110 group-hover:border-primary/50 group-hover:text-primary transition-all">
                <Plus className="w-6 h-6" />
              </div>
              <h3 className="font-semibold text-text-primary group-hover:text-primary transition-colors">Open Drag Builder</h3>
              <p className="text-xs text-text-secondary mt-1">Design a custom email template</p>
            </Link>
            {EMAIL_TEMPLATES.map(template => (
              <Card key={template.id} className="overflow-hidden group border border-border hover:shadow-md transition-all">
                <div className="h-48 bg-bg-secondary relative flex flex-col items-center justify-center p-4 text-center border-b border-border">
                  <ImageIcon className="w-10 h-10 text-border mb-2" />
                  <p className="text-xs text-text-secondary line-clamp-2">{template.previewText}</p>
                  <div className="absolute inset-0 bg-primary/85 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => setPreviewTemplate(template)}
                    >
                      Preview
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      disabled={isCreating}
                      onClick={() => handleUseTemplate(template)}
                    >
                      Use
                    </Button>
                  </div>
                </div>
                <CardContent className="p-4">
                  <div className="flex justify-between items-start mb-2">
                    <h3 className="font-semibold">{template.name}</h3>
                  </div>
                  <Badge className={`border-none px-2 py-0.5 ${template.color}`}>{template.category}</Badge>
                </CardContent>
              </Card>
            ))}
          </div>

          <Dialog open={!!previewTemplate} onOpenChange={(open) => !open && setPreviewTemplate(null)}>
            <DialogContent className="max-w-lg">
              <DialogHeader>
                <DialogTitle>{previewTemplate?.name}</DialogTitle>
                <DialogDescription>
                  Subject: {previewTemplate?.subject}
                </DialogDescription>
              </DialogHeader>
              {previewTemplate && (
                <div className="space-y-4">
                  <div className="p-4 rounded-xl border border-border bg-bg-secondary/40 text-sm text-text-primary space-y-2 leading-relaxed">
                    <p className="text-xs text-text-secondary">{previewTemplate.previewText}</p>
                    <div
                      className="prose prose-sm max-w-none text-text-primary"
                      dangerouslySetInnerHTML={{ __html: previewTemplate.content }}
                    />
                  </div>
                  <div className="flex justify-end gap-2">
                    <Button type="button" variant="outline" onClick={() => setPreviewTemplate(null)}>
                      Close
                    </Button>
                    <Button type="button" disabled={isCreating} onClick={() => handleUseTemplate(previewTemplate)}>
                      Use This Template
                    </Button>
                  </div>
                </div>
              )}
            </DialogContent>
          </Dialog>
        </>
      )}

      {/* ── Analytics Tab ── */}
      {activeTab === "analytics" && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <Card><CardHeader className="pb-2"><CardTitle className="text-sm font-medium text-text-secondary">Total Campaigns</CardTitle></CardHeader><CardContent><div className="text-3xl font-bold">{campaigns.length}</div><p className="text-xs text-text-secondary mt-1 flex items-center gap-1"><TrendingUp className="w-3 h-3 text-green-500" /> All time</p></CardContent></Card>
            <Card><CardHeader className="pb-2"><CardTitle className="text-sm font-medium text-text-secondary">Sent</CardTitle></CardHeader><CardContent><div className="text-3xl font-bold">{campaigns.filter(c => c.status === "completed").length}</div><p className="text-xs text-text-secondary mt-1">Delivered to contacts</p></CardContent></Card>
            <Card><CardHeader className="pb-2"><CardTitle className="text-sm font-medium text-text-secondary">Drafts</CardTitle></CardHeader><CardContent><div className="text-3xl font-bold">{campaigns.filter(c => c.status === "draft").length}</div><p className="text-xs text-text-secondary mt-1">Pending send</p></CardContent></Card>
          </div>
          <Card>
            <CardHeader><CardTitle className="text-sm">Campaigns Created by Month</CardTitle></CardHeader>
            <CardContent>
              <ResponsiveContainer width="100%" height={240}>
                <AreaChart data={analyticsData}>
                  <defs>
                    <linearGradient id="cgFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="var(--color-primary)" stopOpacity={0.3} />
                      <stop offset="95%" stopColor="var(--color-primary)" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" />
                  <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Area type="monotone" dataKey="campaigns" stroke="var(--color-primary)" fill="url(#cgFill)" name="Campaigns" />
                </AreaChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle className="text-sm">Email Opens by Month</CardTitle></CardHeader>
            <CardContent>
              <ResponsiveContainer width="100%" height={240}>
                <BarChart data={analyticsData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" />
                  <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="opens" fill="var(--color-primary)" name="Opens" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  )
}
