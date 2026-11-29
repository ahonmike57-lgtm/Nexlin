"use client"

import { useEffect, useState } from "react"
import { Phone, PhoneOff, SkipForward, CheckCircle2, User, FileText, Save } from "lucide-react"
import { Button } from "@/components/ui/button"
import { toast } from "sonner"

interface SavedCallNote {
  note: string
  savedAt: string
}

function loadSavedNotes(contactId: string): SavedCallNote[] {
  try {
    const raw = localStorage.getItem(`nexlin_call_notes_${contactId}`)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function persistSavedNote(contactId: string, entry: SavedCallNote): SavedCallNote[] {
  const existing = loadSavedNotes(contactId)
  const updated = [entry, ...existing].slice(0, 10)
  try {
    localStorage.setItem(`nexlin_call_notes_${contactId}`, JSON.stringify(updated))
  } catch {
    // Ignore storage quota errors
  }
  return updated
}

export function PowerDialer({ contacts }: { contacts: any[] }) {
  const [active, setActive] = useState(false)
  const [currentIndex, setCurrentIndex] = useState(0)
  const [calling, setCalling] = useState(false)
  const [elapsedSec, setElapsedSec] = useState(0)
  const [callNote, setCallNote] = useState("")
  const [recentNotes, setRecentNotes] = useState<Record<string, SavedCallNote[]>>({})

  const queue = contacts.filter((c) => c.phone)
  const currentContact = queue[currentIndex]

  useEffect(() => {
    if (!active) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setActive(false)
    }
    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [active])

  useEffect(() => {
    if (!calling) return
    const timer = window.setInterval(() => {
      setElapsedSec((s) => s + 1)
    }, 1000)
    return () => window.clearInterval(timer)
  }, [calling])

  if (!active) {
    return (
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => {
          const initialMap: Record<string, SavedCallNote[]> = {}
          queue.slice(0, 20).forEach((c) => {
            initialMap[c.id] = loadSavedNotes(c.id)
          })
          setRecentNotes(initialMap)
          setActive(true)
        }}
        disabled={queue.length === 0}
      >
        <Phone className="w-4 h-4 mr-2 text-primary" /> Start Power Dialer ({queue.length})
      </Button>
    )
  }

  if (!currentContact) {
    return (
      <div
        role="dialog"
        aria-label="Power Dialer Complete"
        className="fixed bottom-20 right-4 sm:right-6 z-50 p-4 bg-bg-primary border border-border rounded-xl shadow-xl w-[calc(100vw-2rem)] sm:w-80 flex flex-col items-center text-center space-y-3"
      >
        <CheckCircle2 className="w-10 h-10 text-emerald-700" />
        <div>
          <h4 className="font-semibold text-text-primary">Power Dialer Queue Complete!</h4>
          <p className="text-xs text-text-secondary">You have completed dialing all queued contacts.</p>
        </div>
        <Button
          type="button"
          size="sm"
          onClick={() => {
            setActive(false)
            setCurrentIndex(0)
            setCalling(false)
            setElapsedSec(0)
          }}
        >
          Close Dialer
        </Button>
      </div>
    )
  }

  const contactNotes = recentNotes[currentContact.id] ?? loadSavedNotes(currentContact.id)

  const handleSaveNote = (advance = false) => {
    const clean = callNote.trim()
    if (clean) {
      const updated = persistSavedNote(currentContact.id, {
        note: clean,
        savedAt: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      })
      setRecentNotes((prev) => ({ ...prev, [currentContact.id]: updated }))
      setCallNote("")
      toast.success("Call note saved")
    }
    if (advance) {
      setCalling(false)
      setElapsedSec(0)
      setCurrentIndex((prev) => prev + 1)
    }
  }

  const handleStartCall = () => {
    const tel = String(currentContact.phone || "").replace(/[^\d+]/g, "")
    setElapsedSec(0)
    setCalling(true)
    toast.info(`Opening device dialer for ${currentContact.firstName || "Contact"} (${currentContact.phone})`)
    if (tel) {
      window.location.href = `tel:${tel}`
    }
  }

  const handleEndCall = () => {
    setCalling(false)
    setElapsedSec(0)
    toast.success("Call timer stopped")
  }

  const formatDuration = (secs: number) => {
    const mins = Math.floor(secs / 60)
    const rem = secs % 60
    return `${String(mins).padStart(2, "0")}:${String(rem).padStart(2, "0")}`
  }

  return (
    <div
      role="dialog"
      aria-label="Power Dialer"
      className="fixed bottom-20 right-4 sm:right-6 z-50 p-4 sm:p-5 bg-bg-primary border border-border rounded-2xl shadow-2xl w-[calc(100vw-2rem)] sm:w-96 max-h-[calc(100vh-7rem)] overflow-y-auto space-y-4"
    >
      <div className="flex items-center justify-between border-b border-border pb-3">
        <div className="flex items-center gap-2">
          <div className={`h-3 w-3 rounded-full ${calling ? "bg-emerald-600 animate-pulse" : "bg-primary"}`} />
          <span className="text-xs font-semibold uppercase tracking-wider text-text-primary">
            Power Dialer ({currentIndex + 1} of {queue.length})
          </span>
          {calling && (
            <span className="text-[11px] font-mono text-emerald-700 font-bold">
              {formatDuration(elapsedSec)}
            </span>
          )}
        </div>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          aria-label="Close Power Dialer"
          className="h-6 w-6 p-0 text-text-secondary"
          onClick={() => {
            setActive(false)
            setCalling(false)
          }}
        >
          ✕
        </Button>
      </div>

      {/* Current Contact Info Card */}
      <div className="p-3 bg-bg-secondary/60 rounded-xl space-y-1">
        <div className="flex items-center gap-2">
          <User className="w-4 h-4 text-primary shrink-0" />
          <span className="font-medium text-sm text-text-primary truncate">
            {currentContact.firstName} {currentContact.lastName}
          </span>
        </div>
        <div className="text-xs text-text-secondary font-mono pl-6">
          {currentContact.phone}
        </div>
        {currentContact.email && (
          <div className="text-xs text-text-secondary pl-6 truncate">
            {currentContact.email}
          </div>
        )}
      </div>

      {/* Quick Call Note */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <label className="text-xs font-medium text-text-secondary flex items-center gap-1">
            <FileText className="w-3 h-3" /> Call Outcome / Note
          </label>
          {callNote.trim() && (
            <button
              type="button"
              onClick={() => handleSaveNote(false)}
              className="text-[11px] font-medium text-primary hover:underline flex items-center gap-1"
            >
              <Save className="w-3 h-3" /> Save
            </button>
          )}
        </div>
        <textarea
          placeholder="Log key notes during call..."
          className="w-full h-16 p-2 text-xs bg-bg-secondary border border-border rounded-lg focus:outline-none focus:border-primary"
          value={callNote}
          onChange={(e) => setCallNote(e.target.value)}
        />
        {contactNotes.length > 0 && (
          <div className="space-y-1 max-h-20 overflow-y-auto pt-1">
            {contactNotes.slice(0, 2).map((n, idx) => (
              <p key={idx} className="text-[11px] text-text-secondary bg-bg-secondary/50 rounded px-2 py-1 truncate">
                <span className="font-mono text-[10px] mr-1.5">{n.savedAt}</span>
                {n.note}
              </p>
            ))}
          </div>
        )}
      </div>

      {/* Control Buttons */}
      <div className="flex items-center justify-between gap-2 pt-1">
        {!calling ? (
          <Button
            type="button"
            className="flex-1 bg-emerald-700 hover:bg-emerald-800 text-white"
            onClick={handleStartCall}
          >
            <Phone className="w-4 h-4 mr-2" /> Call Now
          </Button>
        ) : (
          <Button
            type="button"
            className="flex-1 bg-red-600 hover:bg-red-700 text-white"
            onClick={handleEndCall}
          >
            <PhoneOff className="w-4 h-4 mr-2" /> Hang Up
          </Button>
        )}

        <Button type="button" variant="outline" onClick={() => handleSaveNote(true)}>
          <SkipForward className="w-4 h-4 mr-1" /> {callNote.trim() ? "Save & Next" : "Skip Next"}
        </Button>
      </div>
    </div>
  )
}
