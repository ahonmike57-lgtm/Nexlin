"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import {
  Search,
  Webhook,
  CheckCircle2,
  ArrowRight,
  Key,
  Bot,
  MessageSquare,
  Phone,
  Mail,
  Globe,
  Store,
  Server,
  Mic,
  Clock,
  Loader2,
} from "lucide-react"
import { getAgencyConnectedChannels } from "@/app/actions/channel-credentials"

type ChannelStatusState = {
  sms: { connected: boolean; label: string }
  whatsapp: { connected: boolean; label: string | null }
  email: { connected: boolean; label: string | null }
}

interface ConfigurableIntegration {
  id: string
  name: string
  category: "Messaging & Voice" | "AI & Developer" | "Domains & Apps"
  description: string
  href: string
  actionLabel: string
  icon: React.ElementType
  channelKey?: keyof ChannelStatusState
}

const CONFIGURABLE_INTEGRATIONS: ConfigurableIntegration[] = [
  {
    id: "twilio-sms",
    name: "Twilio SMS & Phone Numbers",
    category: "Messaging & Voice",
    description: "Two-way SMS/MMS routing, virtual numbers, and automated missed-call text-back.",
    href: "/settings/phone-numbers",
    actionLabel: "Manage Numbers",
    icon: Phone,
    channelKey: "sms",
  },
  {
    id: "meta-whatsapp",
    name: "Meta WhatsApp Business API",
    category: "Messaging & Voice",
    description: "Verify Phone Number ID & System User Token with Meta Graph API for inbox messaging.",
    href: "/chat",
    actionLabel: "Configure in Inbox",
    icon: MessageSquare,
    channelKey: "whatsapp",
  },
  {
    id: "email-smtp",
    name: "Agency Email & SMTP Relay",
    category: "Messaging & Voice",
    description: "Custom sender identity, Resend / SMTP relay credentials, and inbound email routing.",
    href: "/settings/branding",
    actionLabel: "Configure Email & SMTP",
    icon: Mail,
    channelKey: "email",
  },
  {
    id: "voice-ai",
    name: "Voice AI & Receptionist",
    category: "Messaging & Voice",
    description: "24/7 AI voice greeting, call handling prompts, and automated follow-up SMS.",
    href: "/voice",
    actionLabel: "Configure Voice AI",
    icon: Mic,
  },
  {
    id: "ai-models",
    name: "AI Models & BYOK Keys",
    category: "AI & Developer",
    description: "Manage OpenAI, Gemini, and Anthropic model selection and encrypted agency API keys.",
    href: "/settings/ai",
    actionLabel: "Manage AI Keys",
    icon: Bot,
  },
  {
    id: "webhooks",
    name: "Custom Outbound Webhooks",
    category: "AI & Developer",
    description: "Send signed HTTPS webhook events when contacts, deals, or forms update.",
    href: "/settings/integrations/webhooks",
    actionLabel: "Manage Webhooks",
    icon: Webhook,
  },
  {
    id: "api-keys",
    name: "Developer REST API Keys",
    category: "AI & Developer",
    description: "Create scoped, SHA-256 hashed API keys for external automations and scripts.",
    href: "/settings/api-keys",
    actionLabel: "Manage API Keys",
    icon: Key,
  },
  {
    id: "mcp-connectors",
    name: "MCP Server Connectors",
    category: "AI & Developer",
    description: "Attach Model Context Protocol servers to extend your AI copilot with external tools.",
    href: "/settings/mcp",
    actionLabel: "Configure MCP",
    icon: Server,
  },
  {
    id: "custom-domains",
    name: "Custom Domains & SSL",
    category: "Domains & Apps",
    description: "Map custom client domains to published funnels, websites, and white-label portals.",
    href: "/settings/domains",
    actionLabel: "Manage Domains",
    icon: Globe,
  },
  {
    id: "marketplace",
    name: "App Marketplace",
    category: "Domains & Apps",
    description: "Install and configure agency apps distributed through your Nexlin portal.",
    href: "/marketplace",
    actionLabel: "Open Marketplace",
    icon: Store,
  },
]

interface RoadmapIntegration {
  id: string
  name: string
  category: string
  description: string
}

const ROADMAP_CONNECTORS: RoadmapIntegration[] = [
  { id: "quickbooks", name: "QuickBooks Online", category: "Accounting", description: "Two-way invoice and general ledger sync." },
  { id: "xero", name: "Xero Accounting", category: "Accounting", description: "Direct Xero OAuth2 tenant invoice sync." },
  { id: "hubspot", name: "HubSpot CRM Sync", category: "CRM", description: "Contact, deal, and lifecycle migration bridge." },
  { id: "salesforce", name: "Salesforce Sync", category: "CRM", description: "Enterprise CRM opportunity synchronization." },
  { id: "slack", name: "Slack Notifications", category: "Team Chat", description: "Channel alerts when leads book or convert." },
  { id: "zoom", name: "Zoom Meetings", category: "Calendars", description: "Auto-generate meeting links on appointment booking." },
  { id: "shopify", name: "Shopify Orders", category: "E-Commerce", description: "Storefront order triggers and cart follow-ups." },
  { id: "meta-ads", name: "Meta Lead Ads", category: "Ads", description: "Instant Facebook & Instagram lead form ingestion." },
  { id: "google-ads", name: "Google Ads Conversions", category: "Ads", description: "Offline closed-won conversion upload." },
  { id: "zapier", name: "Zapier & Make", category: "Automation", description: "Native connector templates alongside custom webhooks." },
]

export default function IntegrationsSettingsPage() {
  const [channels, setChannels] = useState<ChannelStatusState | null>(null)
  const [loadingChannels, setLoadingChannels] = useState(true)
  const [search, setSearch] = useState("")
  const [activeCategory, setActiveCategory] = useState<string>("all")

  useEffect(() => {
    let active = true
    async function loadChannels() {
      try {
        const res = await getAgencyConnectedChannels()
        if (active && res?.data) {
          setChannels(res.data)
        }
      } catch (err) {
        console.error("Failed to load connected channels:", err)
      } finally {
        if (active) setLoadingChannels(false)
      }
    }
    loadChannels()
    return () => {
      active = false
    }
  }, [])

  const q = search.trim().toLowerCase()

  const filteredConfigurable = CONFIGURABLE_INTEGRATIONS.filter((item) => {
    const matchesCat =
      activeCategory === "all" ||
      activeCategory === "Live & Configurable" ||
      item.category === activeCategory
    const matchesQuery =
      !q || item.name.toLowerCase().includes(q) || item.description.toLowerCase().includes(q)
    return matchesCat && matchesQuery
  })

  const showRoadmapSection = activeCategory === "all" || activeCategory === "Roadmap"
  const filteredRoadmap = showRoadmapSection
    ? ROADMAP_CONNECTORS.filter(
        (item) =>
          !q ||
          item.name.toLowerCase().includes(q) ||
          item.description.toLowerCase().includes(q) ||
          item.category.toLowerCase().includes(q)
      )
    : []

  const connectedCount = channels
    ? [channels.sms.connected, channels.whatsapp.connected, channels.email.connected].filter(Boolean).length
    : 0

  return (
    <div className="space-y-6 max-w-6xl">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-text-primary">
            Integrations &amp; Connectivity
          </h2>
          <p className="text-sm text-text-secondary mt-1">
            Configure live messaging, AI, webhook, and developer connections for your agency.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto">
          <Link href="/settings/integrations/webhooks">
            <Button type="button" variant="outline" className="gap-2 text-xs h-10">
              <Webhook className="w-4 h-4 text-primary" /> Manage Webhooks
            </Button>
          </Link>
          <div className="relative flex-1 sm:w-64">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-secondary" />
            <Input
              placeholder="Search integrations..."
              className="pl-9 bg-bg-primary"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>
      </div>

      {/* Live Channel Summary */}
      <Card className="bg-bg-primary border-border">
        <CardContent className="p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm font-medium text-text-primary">
            {loadingChannels ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin text-primary" />
                <span>Checking live channel credentials...</span>
              </>
            ) : (
              <>
                <CheckCircle2 className={`w-4 h-4 ${connectedCount > 0 ? "text-emerald-600" : "text-text-secondary"}`} />
                <span>
                  {connectedCount} of 3 live messaging channels configured (SMS, WhatsApp, Email)
                </span>
              </>
            )}
          </div>
          <Link href="/chat" className="text-xs font-semibold text-primary hover:underline flex items-center gap-1">
            Open Omnichannel Setup <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </CardContent>
      </Card>

      {/* Category Tabs */}
      <div className="flex gap-2 overflow-x-auto pb-2 border-b border-border text-xs">
        {["all", "Live & Configurable", "Messaging & Voice", "AI & Developer", "Domains & Apps", "Roadmap"].map((cat) => (
          <button
            type="button"
            key={cat}
            onClick={() => setActiveCategory(cat)}
            className={`px-3 py-1.5 rounded-lg font-medium capitalize transition-colors whitespace-nowrap ${
              activeCategory === cat
                ? "bg-primary text-white"
                : "bg-bg-primary text-text-secondary hover:bg-bg-secondary"
            }`}
          >
            {cat === "all" ? "All" : cat}
          </button>
        ))}
      </div>

      {/* Configurable & Live Integrations */}
      {filteredConfigurable.length > 0 && (
        <div className="space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-text-secondary">
            Available Now in Settings
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredConfigurable.map((item) => {
              const Icon = item.icon
              const channelInfo = item.channelKey && channels ? channels[item.channelKey] : null
              const isConnected = Boolean(channelInfo?.connected)

              return (
                <Card
                  key={item.id}
                  className="bg-bg-primary border-border flex flex-col justify-between hover:border-primary/50 transition-colors"
                >
                  <CardHeader className="pb-3">
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <Badge variant="outline" className="text-[10px] uppercase font-semibold">
                        {item.category}
                      </Badge>
                      {channelInfo ? (
                        <Badge
                          variant={isConnected ? "success" : "outline"}
                          className="text-[10px]"
                        >
                          {isConnected ? "Connected" : "Needs Setup"}
                        </Badge>
                      ) : (
                        <Badge variant="outline" className="text-[10px] text-primary border-primary/25 bg-primary/5">
                          Ready
                        </Badge>
                      )}
                    </div>
                    <CardTitle className="text-base flex items-center gap-2">
                      <Icon className="w-4 h-4 text-primary shrink-0" />
                      <span className="truncate">{item.name}</span>
                    </CardTitle>
                    <CardDescription className="text-xs text-text-secondary mt-1">
                      {item.description}
                    </CardDescription>
                    {channelInfo?.label && isConnected && (
                      <p className="text-[11px] font-mono text-emerald-700 mt-2 truncate">
                        {channelInfo.label}
                      </p>
                    )}
                  </CardHeader>
                  <CardFooter className="pt-3 border-t border-border flex items-center justify-end">
                    <Link href={item.href}>
                      <Button type="button" size="sm" variant={isConnected ? "outline" : "default"} className="h-8 gap-1.5 text-xs">
                        {item.actionLabel}
                        <ArrowRight className="w-3.5 h-3.5" />
                      </Button>
                    </Link>
                  </CardFooter>
                </Card>
              )
            })}
          </div>
        </div>
      )}

      {/* Roadmap Connectors */}
      {filteredRoadmap.length > 0 && (
        <div className="space-y-3 pt-2">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider text-text-secondary">
              Third-Party OAuth Connectors (Roadmap)
            </h3>
            <span className="text-xs text-text-secondary">
              Use <Link href="/settings/integrations/webhooks" className="text-primary hover:underline">Webhooks</Link> or <Link href="/settings/mcp" className="text-primary hover:underline">MCP</Link> in the meantime
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredRoadmap.map((item) => (
              <Card key={item.id} className="bg-bg-secondary/40 border-border/80 flex flex-col justify-between">
                <CardHeader className="pb-3">
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <Badge variant="outline" className="text-[10px] uppercase font-semibold">
                      {item.category}
                    </Badge>
                    <Badge variant="outline" className="text-[10px] text-text-secondary gap-1">
                      <Clock className="w-3 h-3" /> Coming Soon
                    </Badge>
                  </div>
                  <CardTitle className="text-sm font-semibold text-text-primary">{item.name}</CardTitle>
                  <CardDescription className="text-xs text-text-secondary mt-1">
                    {item.description}
                  </CardDescription>
                </CardHeader>
              </Card>
            ))}
          </div>
        </div>
      )}

      {filteredConfigurable.length === 0 && filteredRoadmap.length === 0 && (
        <div className="p-8 text-center rounded-xl border border-dashed border-border text-sm text-text-secondary">
          No integrations match &ldquo;{search}&rdquo;.
        </div>
      )}
    </div>
  )
}
