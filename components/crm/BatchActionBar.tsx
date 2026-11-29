"use client"

import Link from "next/link"
import { Mail, MessageSquare, Download, Trash2, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { toast } from "sonner"

interface BatchActionBarProps {
  selectedIds: string[]
  totalCount: number
  onClearSelection: () => void
  onSelectAll: () => void
  onBatchDelete?: (ids: string[]) => void
  contacts?: any[]
}

function escapeCsvCell(value: unknown): string {
  const str = value === null || value === undefined ? "" : String(value)
  const neutralized = /^[=+\-@]/.test(str) ? `'${str}` : str
  return `"${neutralized.replace(/"/g, '""')}"`
}

export function BatchActionBar({
  selectedIds,
  totalCount,
  onClearSelection,
  onSelectAll,
  onBatchDelete,
  contacts = []
}: BatchActionBarProps) {
  if (selectedIds.length === 0) return null

  const isAllSelected = selectedIds.length >= totalCount && totalCount > 0

  const handleExportCsv = () => {
    const selectedContacts = contacts.filter((c) => selectedIds.includes(c.id))
    const headers = ["ID", "First Name", "Last Name", "Email", "Phone", "Company", "Lead Score"]
    const rows = selectedContacts.map((c) =>
      [c.id, c.firstName || "", c.lastName || "", c.email || "", c.phone || "", c.company || "", c.leadScore || 0]
        .map(escapeCsvCell)
        .join(",")
    )

    const blob = new Blob([[headers.map(escapeCsvCell).join(","), ...rows].join("\n")], {
      type: "text/csv;charset=utf-8;"
    })
    const url = URL.createObjectURL(blob)
    const link = document.createElement("a")
    link.setAttribute("href", url)
    link.setAttribute("download", `nexlin_contacts_export_${Date.now()}.csv`)
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
    toast.success(`Exported ${selectedContacts.length} contact(s) to CSV`)
  }

  const handleDelete = () => {
    if (onBatchDelete) {
      onBatchDelete(selectedIds)
    }
  }

  return (
    <div className="fixed bottom-20 sm:bottom-6 left-1/2 -translate-x-1/2 z-50 flex flex-wrap items-center justify-center gap-2 sm:gap-3 max-w-[calc(100vw-1.5rem)] bg-bg-primary/95 backdrop-blur-md border border-primary/30 shadow-2xl px-4 py-2.5 sm:px-5 sm:py-3 rounded-2xl animate-in fade-in slide-in-from-bottom-4 duration-200">
      <div className="flex items-center gap-2 pr-2 sm:pr-3 border-r border-border">
        <div className="w-6 h-6 rounded-full bg-primary text-white flex items-center justify-center text-xs font-bold">
          {selectedIds.length}
        </div>
        <span className="text-xs font-semibold text-text-primary">Selected</span>

        {!isAllSelected && totalCount > selectedIds.length && (
          <button
            type="button"
            onClick={onSelectAll}
            className="text-[11px] text-primary hover:underline font-medium ml-1"
          >
            (Select all {totalCount})
          </button>
        )}
      </div>

      {/* Action Buttons */}
      <div className="flex flex-wrap items-center gap-1.5">
        <Link href="/marketing/emails">
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-8 text-xs bg-bg-secondary/60 hover:bg-bg-secondary border-border"
          >
            <Mail className="w-3.5 h-3.5 mr-1.5 text-blue-500" />
            Email Campaigns
          </Button>
        </Link>

        <Link href="/chat">
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-8 text-xs bg-bg-secondary/60 hover:bg-bg-secondary border-border"
          >
            <MessageSquare className="w-3.5 h-3.5 mr-1.5 text-emerald-500" />
            Open Inbox
          </Button>
        </Link>

        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-8 text-xs bg-bg-secondary/60 hover:bg-bg-secondary border-border"
          onClick={handleExportCsv}
        >
          <Download className="w-3.5 h-3.5 mr-1.5 text-purple-500" />
          Export CSV
        </Button>

        {onBatchDelete && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-8 text-xs bg-bg-secondary/60 hover:bg-red-500/10 hover:text-red-600 border-border"
            onClick={handleDelete}
          >
            <Trash2 className="w-3.5 h-3.5 mr-1.5 text-red-600" />
            Delete
          </Button>
        )}
      </div>

      <button
        type="button"
        onClick={onClearSelection}
        aria-label="Deselect all contacts"
        className="p-1 rounded-lg hover:bg-bg-secondary text-text-secondary hover:text-text-primary ml-1"
        title="Deselect All"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  )
}
