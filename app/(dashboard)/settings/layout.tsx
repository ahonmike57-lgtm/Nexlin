"use client"

import { ReactNode, useState } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import {
  Palette, Globe, CreditCard, Link as LinkIcon, Building2,
  ShieldCheck, Users, Phone, Settings, Sparkles, Key, FileText,
  Bot, Layers, Kanban, Server, PhoneCall, ChevronDown
} from "lucide-react"

type SettingsNavGroup = {
  title: string
  items: {
    id: string
    href: string
    label: string
    icon: React.ElementType
    exact?: boolean
  }[]
}

const settingsGroups: SettingsNavGroup[] = [
  {
    title: "Agency & Workspace",
    items: [
      { id: "general", href: "/settings", label: "General Profile", icon: Settings, exact: true },
      { id: "branding", href: "/settings/branding", label: "Branding & Theme", icon: Palette },
      { id: "sub-accounts", href: "/settings/sub-accounts", label: "Sub-Accounts", icon: Building2 },
      { id: "team", href: "/settings/team", label: "Team & Staff", icon: Users },
    ]
  },
  {
    title: "AI & Intelligent Systems",
    items: [
      { id: "ai", href: "/settings/ai", label: "AI Models & Keys", icon: Bot },
      { id: "snapshots", href: "/settings/snapshots", label: "Snapshots & Blueprints", icon: Layers },
      { id: "pipelines", href: "/settings/pipelines", label: "Pipelines & Stages", icon: Kanban },
      { id: "missed-call", href: "/settings/missed-call", label: "Missed Call AI Voice", icon: PhoneCall },
    ]
  },
  {
    title: "Billing & Monetization",
    items: [
      { id: "billing", href: "/settings/billing", label: "Subscription Billing", icon: CreditCard },
      { id: "saas", href: "/settings/saas", label: "SaaS Mode & Markup", icon: Sparkles },
    ]
  },
  {
    title: "Channels & Connectivity",
    items: [
      { id: "domains", href: "/settings/domains", label: "Custom Domains & SSL", icon: Globe },
      { id: "phone-numbers", href: "/settings/phone-numbers", label: "Phone Numbers", icon: Phone },
      { id: "trigger-links", href: "/settings/trigger-links", label: "Trigger Links & Tracking", icon: LinkIcon },
      { id: "integrations", href: "/settings/integrations", label: "Integrations & Webhooks", icon: LinkIcon },
      { id: "api-keys", href: "/settings/api-keys", label: "Developer & API Keys", icon: Key },
      { id: "mcp", href: "/settings/mcp", label: "MCP Server Connectors", icon: Server },
      { id: "custom-menu", href: "/settings/custom-menu", label: "Custom Menu Links", icon: Globe },
    ]
  },
  {
    title: "Security & Governance",
    items: [
      { id: "security", href: "/settings/security", label: "Security & 2FA", icon: ShieldCheck },
      { id: "audit-logs", href: "/settings/audit-logs", label: "Audit Logs", icon: FileText },
    ]
  }
]

export default function SettingsLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname()
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)

  const allTabs = settingsGroups.flatMap((g) => g.items)
  const activeTab =
    allTabs.find((tab) => (tab.exact ? pathname === tab.href : pathname.startsWith(tab.href))) ||
    allTabs[0]
  const ActiveIcon = activeTab.icon

  const renderNavGroups = (onSelect?: () => void) => (
    <nav aria-label="Settings" className="space-y-6">
      {settingsGroups.map((group) => (
        <div key={group.title} className="space-y-1">
          <h3 className="text-[11px] font-bold uppercase tracking-wider text-text-secondary/70 px-3 mb-2">
            {group.title}
          </h3>
          <div className="space-y-0.5">
            {group.items.map((tab) => {
              const isActive = tab.exact ? pathname === tab.href : pathname.startsWith(tab.href)
              const Icon = tab.icon

              return (
                <Link
                  key={tab.id}
                  href={tab.href}
                  onClick={onSelect}
                  className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs font-semibold transition-all ${
                    isActive
                      ? "bg-primary text-white shadow-sm shadow-primary/25 font-bold"
                      : "text-text-secondary hover:bg-bg-primary hover:text-text-primary"
                  }`}
                >
                  <Icon className={`w-4 h-4 shrink-0 ${isActive ? "text-white" : "text-text-secondary"}`} />
                  <span className="truncate">{tab.label}</span>
                </Link>
              )
            })}
          </div>
        </div>
      ))}
    </nav>
  )

  return (
    <div className="h-full flex flex-col">
      <div className="mb-4 sm:mb-6">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">Settings</h1>
        <p className="text-sm sm:text-base text-text-secondary mt-1">
          Manage your agency preferences, integrations, billing, and developer tools.
        </p>
      </div>

      {/* Mobile Collapsible Settings Navigation */}
      <div className="lg:hidden mb-4">
        <button
          type="button"
          aria-expanded={mobileMenuOpen}
          onClick={() => setMobileMenuOpen((prev) => !prev)}
          className="w-full flex items-center justify-between px-4 py-3 rounded-xl bg-bg-primary border border-border text-sm font-semibold text-text-primary shadow-sm"
        >
          <span className="flex items-center gap-2.5 truncate">
            <ActiveIcon className="w-4 h-4 text-primary shrink-0" />
            <span className="truncate">{activeTab.label}</span>
          </span>
          <ChevronDown
            className={`w-4 h-4 text-text-secondary shrink-0 transition-transform ${
              mobileMenuOpen ? "rotate-180" : ""
            }`}
          />
        </button>

        {mobileMenuOpen && (
          <div className="mt-2 p-3 rounded-xl bg-bg-primary border border-border shadow-lg max-h-[60vh] overflow-y-auto custom-scrollbar">
            {renderNavGroups(() => setMobileMenuOpen(false))}
          </div>
        )}
      </div>

      <div className="flex flex-col lg:flex-row gap-6 flex-1 lg:overflow-hidden min-h-0">
        {/* Desktop Categorized Navigation Sidebar */}
        <div className="hidden lg:block w-56 flex-shrink-0 lg:overflow-y-auto pr-2 custom-scrollbar">
          {renderNavGroups()}
        </div>

        {/* Content Area */}
        <div className="flex-1 min-w-0 lg:overflow-y-auto pb-12 pr-1 custom-scrollbar">
          {children}
        </div>
      </div>
    </div>
  )
}
