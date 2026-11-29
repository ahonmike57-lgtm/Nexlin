"use client"

import { useEffect, useMemo, useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { Search, Download, MoreHorizontal, Mail, Phone, Flame, Sparkles, Building2, Globe, Cpu, Users2, DollarSign, Target, CheckCircle2, Loader2, Trash2, Copy } from "lucide-react"
import AddContactModal from "./AddContactModal"
import { MergeContactsDialog } from "@/components/crm/MergeContactsDialog"
import { PowerDialer } from "@/components/crm/PowerDialer"
import { BatchActionBar } from "@/components/crm/BatchActionBar"
import { enrichContact, EnrichedFirmographics } from "@/app/actions/enrichment"
import { deleteContact } from "@/app/actions/contacts"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { toast } from "sonner"

const PAGE_SIZE = 25

function escapeCsvCell(value: unknown): string {
  const str = value === null || value === undefined ? "" : String(value)
  const neutralized = /^[=+\-@]/.test(str) ? `'${str}` : str
  return `"${neutralized.replace(/"/g, '""')}"`
}

const getScoreColor = (score: number) => {
  if (score >= 80) return "text-red-500 bg-red-500/10 border-red-500/20";
  if (score >= 50) return "text-orange-500 bg-orange-500/10 border-orange-500/20";
  if (score >= 20) return "text-yellow-500 bg-yellow-500/10 border-yellow-500/20";
  return "text-blue-500 bg-blue-500/10 border-blue-500/20";
};

export default function ContactsClient({ initialContacts }: { initialContacts: any[] }) {
  const [contacts, setContacts] = useState(initialContacts)
  const [searchTerm, setSearchTerm] = useState("")
  const [scoreFilter, setScoreFilter] = useState<"all" | "hot" | "warm" | "cold" | "has_email" | "has_phone">("all")
  const [currentPage, setCurrentPage] = useState(1)
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [isDeleting, setIsDeleting] = useState(false)

  // Enrichment Modal State
  const [enrichingId, setEnrichingId] = useState<string | null>(null)
  const [activeEnrichment, setActiveEnrichment] = useState<{
    contact: any
    data: EnrichedFirmographics
  } | null>(null)

  useEffect(() => {
    setContacts(initialContacts)
  }, [initialContacts])

  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase()
    return contacts.filter((c) => {
      if (q) {
        const fullName = `${c.firstName || ""} ${c.lastName || ""}`.trim().toLowerCase()
        const matchesQuery =
          fullName.includes(q) ||
          (c.email || "").toLowerCase().includes(q) ||
          (c.company || "").toLowerCase().includes(q)
        if (!matchesQuery) return false
      }

      const score = Number(c.leadScore || 0)
      if (scoreFilter === "hot") return score >= 80
      if (scoreFilter === "warm") return score >= 50 && score < 80
      if (scoreFilter === "cold") return score < 50
      if (scoreFilter === "has_email") return Boolean(c.email)
      if (scoreFilter === "has_phone") return Boolean(c.phone)
      return true
    })
  }, [contacts, searchTerm, scoreFilter])

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const safePage = Math.min(currentPage, totalPages)
  const paginated = useMemo(
    () => filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [filtered, safePage]
  )

  const toggleSelectAll = () => {
    if (filtered.length > 0 && selectedIds.length === filtered.length) {
      setSelectedIds([])
    } else {
      setSelectedIds(filtered.map((c) => c.id))
    }
  }

  const toggleSelectOne = (id: string, e: React.MouseEvent) => {
    e.stopPropagation()
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    )
  }

  const handleBatchDelete = async (ids: string[]) => {
    if (ids.length === 0 || isDeleting) return
    if (!window.confirm(`Permanently delete ${ids.length} selected contact(s)?`)) return

    setIsDeleting(true)
    const results = await Promise.allSettled(ids.map((id) => deleteContact(id)))
    const deletedIds: string[] = []
    let firstError: string | null = null

    results.forEach((res, idx) => {
      if (res.status === "fulfilled" && res.value?.success) {
        deletedIds.push(ids[idx])
      } else if (!firstError) {
        firstError =
          res.status === "fulfilled"
            ? res.value && "error" in res.value
              ? String(res.value.error)
              : "Failed to delete contact"
            : "Failed to delete contact"
      }
    })

    if (deletedIds.length > 0) {
      const deletedSet = new Set(deletedIds)
      setContacts((prev) => prev.filter((c) => !deletedSet.has(c.id)))
      setSelectedIds((prev) => prev.filter((id) => !deletedSet.has(id)))
      toast.success(`Deleted ${deletedIds.length} contact(s)`)
    }
    if (deletedIds.length < ids.length) {
      toast.error(firstError || `Failed to delete ${ids.length - deletedIds.length} contact(s)`)
    }
    setIsDeleting(false)
  }

  const handleDeleteSingle = async (contact: any) => {
    const label = `${contact.firstName || ""} ${contact.lastName || ""}`.trim() || contact.email || "this contact"
    if (!window.confirm(`Permanently delete ${label}?`)) return

    const res = await deleteContact(contact.id)
    if (res.success) {
      setContacts((prev) => prev.filter((c) => c.id !== contact.id))
      setSelectedIds((prev) => prev.filter((id) => id !== contact.id))
      toast.success(`Deleted ${label}`)
    } else {
      toast.error("error" in res ? res.error : "Failed to delete contact")
    }
  }

  const handleCopyEmail = async (email: string) => {
    try {
      await navigator.clipboard.writeText(email)
      toast.success("Email copied to clipboard")
    } catch {
      toast.error(`Email: ${email}`)
    }
  }

  const handleExportAllCsv = () => {
    if (filtered.length === 0) {
      toast.info("No contacts to export")
      return
    }
    const headers = ["ID", "First Name", "Last Name", "Email", "Phone", "Company", "Lead Score"]
    const rows = filtered.map((c) =>
      [c.id, c.firstName || "", c.lastName || "", c.email || "", c.phone || "", c.company || "", c.leadScore || 0]
        .map(escapeCsvCell)
        .join(",")
    )
    const blob = new Blob([[headers.map(escapeCsvCell).join(","), ...rows].join("\n")], {
      type: "text/csv;charset=utf-8;",
    })
    const url = URL.createObjectURL(blob)
    const link = document.createElement("a")
    link.href = url
    link.download = `nexlin_contacts_${Date.now()}.csv`
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
    toast.success(`Exported ${filtered.length} contact(s) to CSV`)
  }

  const handleEnrich = async (contact: any) => {
    setEnrichingId(contact.id)
    const res = await enrichContact(contact.id)
    setEnrichingId(null)

    if (res.success && res.data) {
      toast.success(`Enriched firmographics for ${contact.firstName}!`)
      setActiveEnrichment({
        contact,
        data: res.data.firmographics
      })
      if (res.data.firmographics.companyName && !contact.company) {
        setContacts(prev => prev.map(c => c.id === contact.id ? { ...c, company: res.data.firmographics.companyName } : c))
      }
    } else {
      toast.error('error' in res ? res.error : "Enrichment failed")
    }
  }

  return (
    <div className="h-full flex flex-col">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">Contacts</h1>
          <p className="text-sm sm:text-base text-text-secondary">Manage your leads with 1-click B2B firmographic enrichment ({contacts.length} total).</p>
        </div>
        <div className="flex flex-wrap gap-2 items-center">
          <PowerDialer contacts={contacts} />
          <MergeContactsDialog />
          <Button type="button" variant="outline" onClick={handleExportAllCsv}>
            <Download className="w-4 h-4 mr-2" /> Export
          </Button>
          <AddContactModal />
        </div>
      </div>

      <div className="bg-bg-primary rounded-xl shadow-soft border border-border flex-1 flex flex-col overflow-hidden">
        {/* Toolbar */}
        <div className="p-4 border-b border-border flex flex-col sm:flex-row gap-3 justify-between items-stretch sm:items-center bg-bg-secondary/50">
          <div className="relative w-full sm:max-w-md">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-secondary" />
            <Input 
              placeholder="Search by name, email, or company..." 
              className="pl-9 bg-bg-primary"
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value)
                setCurrentPage(1)
              }}
            />
          </div>
          <div className="flex gap-2 w-full sm:w-auto items-center">
            <select
              aria-label="Filter contacts"
              value={scoreFilter}
              onChange={(e) => {
                setScoreFilter(e.target.value as any)
                setCurrentPage(1)
              }}
              className="h-9 px-3 rounded-lg bg-bg-primary border border-border text-xs font-medium text-text-primary focus:outline-none focus:ring-2 focus:ring-primary/40 w-full sm:w-auto"
            >
              <option value="all">All Contacts</option>
              <option value="hot">Hot Leads (80+)</option>
              <option value="warm">Warm Leads (50–79)</option>
              <option value="cold">Cold Leads (&lt;50)</option>
              <option value="has_email">Has Email</option>
              <option value="has_phone">Has Phone</option>
            </select>
          </div>
        </div>

        {/* Table */}
        <div className="flex-1 overflow-auto">
          <table className="w-full text-sm text-left">
            <thead className="text-xs text-text-secondary uppercase bg-bg-secondary/80 sticky top-0 z-10">
              <tr>
                <th className="px-3 sm:px-4 py-3 font-semibold w-10">
                  <input
                    type="checkbox"
                    aria-label="Select all filtered contacts"
                    className="rounded border-border accent-primary cursor-pointer"
                    checked={filtered.length > 0 && selectedIds.length === filtered.length}
                    onChange={toggleSelectAll}
                  />
                </th>
                <th className="px-3 sm:px-4 py-3 font-semibold">Name</th>
                <th className="px-3 sm:px-4 py-3 font-semibold">Contact Info</th>
                <th className="px-3 sm:px-4 py-3 font-semibold">Company</th>
                <th className="px-3 sm:px-4 py-3 font-semibold">Lead Score</th>
                <th className="px-3 sm:px-4 py-3 font-semibold">Enrichment</th>
                <th className="px-3 sm:px-4 py-3 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {paginated.length === 0 && (
                <tr>
                  <td colSpan={7} className="text-center py-8 text-text-secondary">
                    {searchTerm || scoreFilter !== "all"
                      ? "No contacts match the current search or filter."
                      : 'No contacts found. Click "Add Contact" to create one.'}
                  </td>
                </tr>
              )}
              {paginated.map((contact) => {
                const isSelected = selectedIds.includes(contact.id)
                const fullName = `${contact.firstName || ""} ${contact.lastName || ""}`.trim() || "Contact"
                return (
                  <tr
                    key={contact.id}
                    className={`transition-colors group ${
                      isSelected ? "bg-primary/5 hover:bg-primary/10" : "hover:bg-bg-secondary/50"
                    }`}
                  >
                    <td className="px-3 sm:px-4 py-3" onClick={(e) => toggleSelectOne(contact.id, e)}>
                      <input
                        type="checkbox"
                        aria-label={`Select ${fullName}`}
                        className="rounded border-border accent-primary cursor-pointer"
                        checked={isSelected}
                        onChange={() => {}}
                      />
                    </td>
                    <td className="px-3 sm:px-4 py-3 font-medium text-text-primary whitespace-nowrap">
                      <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-full bg-primary/10 text-primary flex items-center justify-center font-bold shrink-0">
                          {contact.firstName?.charAt(0) || "U"}
                        </div>
                        <div className="truncate max-w-[160px]">{contact.firstName} {contact.lastName}</div>
                      </div>
                    </td>
                  <td className="px-3 sm:px-4 py-3">
                    <div className="flex flex-col gap-1 text-text-secondary">
                      <span className="flex items-center gap-1 hover:text-primary truncate max-w-[180px]"><Mail className="w-3 h-3 shrink-0" /> <span className="truncate">{contact.email || "-"}</span></span>
                      {contact.phone && <span className="flex items-center gap-1 hover:text-primary whitespace-nowrap"><Phone className="w-3 h-3 shrink-0" /> {contact.phone}</span>}
                    </div>
                  </td>
                  <td className="px-3 sm:px-4 py-3 text-text-secondary font-medium truncate max-w-[140px]">{contact.company || "-"}</td>
                  <td className="px-3 sm:px-4 py-3">
                    <div className="flex items-center gap-2">
                       <Badge variant="outline" className={`font-medium ${getScoreColor(contact.leadScore || 0)}`}>
                         <Flame className="w-3 h-3 mr-1" />
                         {contact.leadScore || 0}
                       </Badge>
                       <div className="w-14 h-1.5 bg-bg-secondary rounded-full overflow-hidden hidden sm:block">
                         <div 
                           className={`h-full ${contact.leadScore >= 80 ? 'bg-red-500' : contact.leadScore >= 50 ? 'bg-orange-500' : contact.leadScore >= 20 ? 'bg-yellow-500' : 'bg-blue-500'}`} 
                           style={{ width: `${Math.min(contact.leadScore || 0, 100)}%` }}
                         />
                       </div>
                    </div>
                  </td>
                  <td className="px-3 sm:px-4 py-3 whitespace-nowrap">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={(e) => {
                        e.stopPropagation()
                        handleEnrich(contact)
                      }}
                      disabled={enrichingId === contact.id}
                      className="h-7 text-xs gap-1.5 border-primary/30 text-primary hover:bg-primary/10"
                    >
                      {enrichingId === contact.id ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <Sparkles className="w-3 h-3 text-primary" />
                      )}
                      {enrichingId === contact.id ? "Enriching..." : "Enrich"}
                    </Button>
                  </td>
                  <td className="px-3 sm:px-4 py-3 text-right whitespace-nowrap">
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={`Actions for ${fullName}`}
                          className="opacity-100 sm:opacity-60 sm:group-hover:opacity-100 transition-opacity"
                        >
                          <MoreHorizontal className="w-4 h-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="text-xs">
                        <DropdownMenuItem onClick={() => handleEnrich(contact)} className="gap-2">
                          <Sparkles className="w-3.5 h-3.5 text-primary" /> Enrich Firmographics
                        </DropdownMenuItem>
                        {contact.email && (
                          <DropdownMenuItem onClick={() => handleCopyEmail(contact.email)} className="gap-2">
                            <Copy className="w-3.5 h-3.5" /> Copy Email
                          </DropdownMenuItem>
                        )}
                        <DropdownMenuItem
                          onClick={() => handleDeleteSingle(contact)}
                          className="gap-2 text-red-600"
                        >
                          <Trash2 className="w-3.5 h-3.5" /> Delete Contact
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </td>
                </tr>
              )})}
            </tbody>
          </table>
        </div>
        
        {/* Pagination */}
        <div className="p-4 border-t border-border flex flex-wrap items-center justify-between gap-2 text-sm text-text-secondary bg-bg-secondary/50">
          <div>
            Showing {filtered.length === 0 ? 0 : (safePage - 1) * PAGE_SIZE + 1}–{Math.min(safePage * PAGE_SIZE, filtered.length)} of {filtered.length} contact{filtered.length === 1 ? "" : "s"}
            {searchTerm ? ` matching "${searchTerm}"` : ""}
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={safePage <= 1}
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
            >
              Previous
            </Button>
            <span className="text-xs font-medium px-2">
              Page {safePage} of {totalPages}
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={safePage >= totalPages}
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
            >
              Next
            </Button>
          </div>
        </div>
      </div>

      {/* Firmographics Drawer Dialog */}
      {activeEnrichment && (
        <Dialog open={!!activeEnrichment} onOpenChange={() => setActiveEnrichment(null)}>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Building2 className="w-5 h-5 text-primary" />
                {activeEnrichment.data.companyName}
              </DialogTitle>
              <DialogDescription className="flex items-center gap-2 pt-1 font-mono text-xs">
                <Globe className="w-3.5 h-3.5" /> {activeEnrichment.data.domain} · {activeEnrichment.data.industry}
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 pt-2 text-sm">
              {/* Firmographics Matrix */}
              <div className="grid grid-cols-2 gap-3">
                <div className="bg-bg-secondary p-3 rounded-xl border border-border">
                  <p className="text-xs text-text-secondary flex items-center gap-1">
                    <Users2 className="w-3.5 h-3.5" /> Company Size
                  </p>
                  <p className="text-sm font-semibold mt-1 text-text-primary">
                    {activeEnrichment.data.employeeRange}
                  </p>
                </div>

                <div className="bg-bg-secondary p-3 rounded-xl border border-border">
                  <p className="text-xs text-text-secondary flex items-center gap-1">
                    <DollarSign className="w-3.5 h-3.5" /> Estimated Revenue
                  </p>
                  <p className="text-sm font-semibold mt-1 text-success">
                    {activeEnrichment.data.estimatedRevenue}
                  </p>
                </div>
              </div>

              {/* Buyer Persona & Pain Points */}
              <div className="bg-bg-secondary p-3.5 rounded-xl border border-border space-y-2">
                <p className="text-xs font-semibold text-text-primary flex items-center gap-1.5">
                  <Target className="w-4 h-4 text-primary" /> Buyer Persona
                </p>
                <p className="text-xs text-text-secondary leading-relaxed">
                  {activeEnrichment.data.buyerPersona}
                </p>
              </div>

              {/* Tech Stack */}
              <div>
                <p className="text-xs font-semibold text-text-secondary uppercase tracking-wider mb-2 flex items-center gap-1">
                  <Cpu className="w-3.5 h-3.5" /> Detected Tech Stack
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {activeEnrichment.data.techStack?.map((tech, idx) => (
                    <span key={idx} className="px-2.5 py-1 rounded-md bg-primary/10 text-primary border border-primary/20 text-xs font-medium">
                      {tech}
                    </span>
                  ))}
                </div>
              </div>

              {/* Suggested Pitch Hook */}
              <div className="bg-primary/5 border border-primary/20 p-3.5 rounded-xl space-y-1">
                <p className="text-xs font-bold text-primary flex items-center gap-1">
                  <Sparkles className="w-3.5 h-3.5" /> AI Recommended Pitch
                </p>
                <p className="text-xs text-text-primary leading-relaxed">
                  &ldquo;{activeEnrichment.data.suggestedPitch}&rdquo;
                </p>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      )}

      {/* Floating Multi-Select Batch Action Dock */}
      <BatchActionBar
        selectedIds={selectedIds}
        totalCount={filtered.length}
        onClearSelection={() => setSelectedIds([])}
        onSelectAll={() => setSelectedIds(filtered.map((c) => c.id))}
        onBatchDelete={handleBatchDelete}
        contacts={contacts}
      />
    </div>
  )
}

