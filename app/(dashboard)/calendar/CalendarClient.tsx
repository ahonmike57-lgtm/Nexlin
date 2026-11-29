"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Plus, ChevronLeft, ChevronRight, User, Settings2, CreditCard, Sparkles, Users, X, Info } from "lucide-react"
import { addDays, startOfWeek, format } from "date-fns"
import { createAppointment } from "@/app/actions/calendar"
import { Switch } from "@/components/ui/switch"
import { toast } from "sonner"

export default function CalendarClient({
  initialAppointments,
  contacts,
  agencyId,
}: {
  initialAppointments: any[]
  contacts: any[]
  agencyId: string
}) {
  const [appointments, setAppointments] = useState(initialAppointments)
  const [weekOffset, setWeekOffset] = useState(0)
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)

  // New appointment form state
  const [title, setTitle] = useState("")
  const [contactId, setContactId] = useState("")
  const [date, setDate] = useState(format(new Date(), "yyyy-MM-dd"))
  const [time, setTime] = useState("09:00")

  // Local booking display preferences state
  const [showSettings, setShowSettings] = useState(false)
  const [paidEnabled, setPaidEnabled] = useState(false)
  const [depositAmount, setDepositAmount] = useState("50")
  const [roundRobinEnabled, setRoundRobinEnabled] = useState(false)
  const [aiRemindersEnabled, setAiRemindersEnabled] = useState(true)

  const prefsStorageKey = `nexlin_calendar_prefs_${agencyId}`

  useEffect(() => {
    setAppointments(initialAppointments)
  }, [initialAppointments])

  useEffect(() => {
    try {
      const saved = localStorage.getItem(prefsStorageKey)
      if (!saved) return
      const parsed = JSON.parse(saved)
      if (typeof parsed.paidEnabled === "boolean") setPaidEnabled(parsed.paidEnabled)
      if (typeof parsed.depositAmount === "string") setDepositAmount(parsed.depositAmount)
      if (typeof parsed.roundRobinEnabled === "boolean") setRoundRobinEnabled(parsed.roundRobinEnabled)
      if (typeof parsed.aiRemindersEnabled === "boolean") setAiRemindersEnabled(parsed.aiRemindersEnabled)
    } catch {
      // Ignore invalid stored preferences
    }
  }, [prefsStorageKey])

  useEffect(() => {
    if (!isModalOpen && !showSettings) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setIsModalOpen(false)
        setShowSettings(false)
      }
    }
    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [isModalOpen, showSettings])

  const openModalAtSlot = (day?: Date, hour?: number) => {
    if (day) setDate(format(day, "yyyy-MM-dd"))
    if (typeof hour === "number") setTime(`${String(hour).padStart(2, "0")}:00`)
    setIsModalOpen(true)
  }

  const handleCreateAppointment = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!title.trim() || !contactId || !date || !time) return

    setIsSubmitting(true)
    const startTime = new Date(`${date}T${time}`)
    const endTime = new Date(startTime.getTime() + 60 * 60 * 1000) // 1 hour duration

    const res = await createAppointment(agencyId, {
      title: title.trim(),
      contactId,
      startTime,
      endTime,
    })

    if (res.success && res.data) {
      setAppointments((prev) => [...prev, res.data])
      setIsModalOpen(false)
      setTitle("")
      setContactId("")
      toast.success("Appointment booked")
    } else {
      toast.error(res.error || "Failed to create appointment")
    }
    setIsSubmitting(false)
  }

  const handleSavePreferences = () => {
    try {
      localStorage.setItem(
        prefsStorageKey,
        JSON.stringify({
          paidEnabled,
          depositAmount,
          roundRobinEnabled,
          aiRemindersEnabled,
        })
      )
      setShowSettings(false)
      toast.success("Calendar preferences saved for this browser")
    } catch {
      toast.error("Unable to save calendar preferences")
    }
  }

  // Generate week days from current weekOffset
  const startDate = addDays(startOfWeek(new Date(), { weekStartsOn: 1 }), weekOffset * 7)
  const days = Array.from({ length: 7 }).map((_, i) => addDays(startDate, i))
  const hours = Array.from({ length: 12 }).map((_, i) => i + 8) // 8 AM to 7 PM
  const todayStr = format(new Date(), "yyyy-MM-dd")

  return (
    <>
      <div className="bg-bg-primary rounded-xl border border-border shadow-sm flex flex-col flex-1 overflow-hidden">
        {/* Toolbar */}
        <div className="p-4 border-b border-border flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 sm:gap-4">
            <Button type="button" variant="outline" size="sm" onClick={() => setWeekOffset(0)}>
              Today
            </Button>
            <div className="flex items-center gap-1">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Previous week"
                onClick={() => setWeekOffset((w) => w - 1)}
                className="w-8 h-8"
              >
                <ChevronLeft className="w-4 h-4 text-text-secondary" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Next week"
                onClick={() => setWeekOffset((w) => w + 1)}
                className="w-8 h-8"
              >
                <ChevronRight className="w-4 h-4 text-text-secondary" />
              </Button>
            </div>
            <h2 className="font-semibold text-base sm:text-lg">
              {format(days[0], "MMM d")} – {format(days[6], "MMM d, yyyy")}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            <Button type="button" variant="outline" size="sm" onClick={() => setShowSettings(true)}>
              <Settings2 className="w-4 h-4 mr-2" /> Preferences
            </Button>
            <Button type="button" size="sm" className="gap-2" onClick={() => openModalAtSlot()}>
              <Plus className="w-4 h-4" /> New Appointment
            </Button>
          </div>
        </div>

        {/* Calendar Grid */}
        <div className="flex-1 overflow-auto flex relative bg-bg-secondary/30">
          {/* Time Column */}
          <div className="w-16 flex-shrink-0 border-r border-border bg-bg-primary sticky left-0 z-10">
            <div className="h-12 border-b border-border" />
            {hours.map((hour) => (
              <div key={hour} className="h-20 border-b border-border/50 text-right pr-2 pt-2">
                <span className="text-[11px] text-text-secondary">
                  {hour > 12 ? `${hour - 12}:00 PM` : hour === 12 ? "12:00 PM" : `${hour}:00 AM`}
                </span>
              </div>
            ))}
          </div>

          {/* Days Columns */}
          <div className="flex-1 flex min-w-[780px]">
            {days.map((day, i) => {
              const dayKey = format(day, "yyyy-MM-dd")
              const isToday = dayKey === todayStr

              return (
                <div key={i} className="flex-1 border-r border-border min-w-0">
                  {/* Day Header */}
                  <div className="h-12 border-b border-border bg-bg-primary flex flex-col items-center justify-center sticky top-0 z-10">
                    <span className="text-[10px] text-text-secondary uppercase">{format(day, "EEE")}</span>
                    <span
                      className={`text-sm sm:text-base font-semibold ${
                        isToday
                          ? "text-white bg-primary rounded-full w-7 h-7 flex items-center justify-center"
                          : ""
                      }`}
                    >
                      {format(day, "d")}
                    </span>
                  </div>

                  {/* Time Slots */}
                  <div className="relative">
                    {hours.map((hour) => (
                      <button
                        key={hour}
                        type="button"
                        aria-label={`Schedule appointment on ${format(day, "MMM d")} at ${hour}:00`}
                        onClick={() => openModalAtSlot(day, hour)}
                        className="block w-full h-20 border-b border-border/50 hover:bg-primary/5 transition-colors cursor-pointer text-left"
                      />
                    ))}

                    {/* Render Appointments */}
                    {appointments
                      .filter((app) => format(new Date(app.startTime), "yyyy-MM-dd") === dayKey)
                      .map((app) => {
                        const appStart = new Date(app.startTime)
                        const appEnd = new Date(app.endTime)
                        const startHour = appStart.getHours() + appStart.getMinutes() / 60
                        const duration = Math.max(0.5, (appEnd.getTime() - appStart.getTime()) / (1000 * 60 * 60))

                        const top = Math.max(0, (startHour - 8) * 80)
                        const height = duration * 80

                        if (startHour < 8 || startHour > 19) return null

                        return (
                          <div
                            key={app.id}
                            className="absolute left-1 right-1 bg-primary/10 border border-primary/30 rounded-md p-2 overflow-hidden shadow-sm pointer-events-none"
                            style={{ top: `${top}px`, height: `${height}px` }}
                          >
                            <h4 className="text-xs font-semibold text-primary truncate">{app.title}</h4>
                            <p className="text-[10px] text-text-secondary truncate mt-1 flex items-center gap-1">
                              <User className="w-3 h-3 shrink-0" /> {app.contact?.firstName}
                            </p>
                          </div>
                        )
                      })}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      </div>

      {/* New Appointment Modal */}
      {isModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 animate-in fade-in duration-200"
          onClick={() => setIsModalOpen(false)}
        >
          <div
            role="dialog"
            aria-label="New Appointment"
            onClick={(e) => e.stopPropagation()}
            className="bg-bg-primary rounded-xl shadow-xl border border-border w-full max-w-md overflow-hidden animate-in zoom-in-95 duration-200"
          >
            <div className="px-6 py-4 border-b border-border flex items-center justify-between">
              <h3 className="text-lg font-semibold">New Appointment</h3>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                aria-label="Close appointment modal"
                className="p-1 rounded-lg text-text-secondary hover:bg-bg-secondary hover:text-text-primary"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateAppointment} className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-medium mb-1">Title</label>
                <Input required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Discovery Call" />
              </div>

              <div>
                <label className="block text-sm font-medium mb-1">Contact</label>
                <select
                  required
                  value={contactId}
                  onChange={(e) => setContactId(e.target.value)}
                  className="w-full bg-bg-secondary border border-border rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/50"
                >
                  <option value="">Select Contact...</option>
                  {contacts.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.firstName} {c.lastName}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium mb-1">Date</label>
                  <Input type="date" required value={date} onChange={(e) => setDate(e.target.value)} />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1">Time</label>
                  <Input type="time" required value={time} onChange={(e) => setTime(e.target.value)} />
                </div>
              </div>

              <div className="pt-4 flex justify-end gap-3 border-t border-border mt-6">
                <Button type="button" variant="ghost" onClick={() => setIsModalOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={isSubmitting}>
                  {isSubmitting ? "Saving..." : "Save Appointment"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Calendar Preferences Modal */}
      {showSettings && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-in fade-in duration-200"
          onClick={() => setShowSettings(false)}
        >
          <div
            role="dialog"
            aria-label="Booking Preferences"
            onClick={(e) => e.stopPropagation()}
            className="bg-bg-primary rounded-2xl shadow-2xl border border-border w-full max-w-lg max-h-[90vh] overflow-y-auto animate-in zoom-in-95 duration-200"
          >
            <div className="px-6 py-5 border-b border-border bg-bg-secondary/60 flex items-start justify-between gap-3">
              <div>
                <h3 className="text-lg sm:text-xl font-bold text-text-primary">Calendar &amp; Booking Preferences</h3>
                <p className="text-xs sm:text-sm text-text-secondary mt-1">
                  Configure local scheduling preferences. Connect payment &amp; messaging providers in Integrations.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowSettings(false)}
                aria-label="Close preferences modal"
                className="p-1.5 rounded-lg text-text-secondary hover:bg-bg-secondary hover:text-text-primary shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 sm:p-6 space-y-4">
              <div className="flex items-start gap-2.5 p-3 rounded-xl border border-primary/20 bg-primary/5 text-xs text-text-secondary">
                <Info className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                <span>
                  Preferences toggled here are stored locally on this device. To configure live Stripe, Twilio, or Resend credentials, visit{" "}
                  <Link href="/settings/integrations" className="text-primary font-semibold hover:underline">
                    Settings &rarr; Integrations
                  </Link>.
                </span>
              </div>

              {/* Paid Appointments */}
              <div className="flex items-start gap-4 p-4 rounded-xl border border-border bg-bg-secondary/50">
                <div className="w-10 h-10 rounded-full bg-blue-500/10 flex items-center justify-center text-blue-600 shrink-0">
                  <CreditCard className="w-5 h-5" />
                </div>
                <div className="flex-1">
                  <div className="flex items-center justify-between mb-1.5">
                    <h4 className="font-bold text-sm text-text-primary">Booking Deposit Prompt</h4>
                    <Switch checked={paidEnabled} onCheckedChange={setPaidEnabled} />
                  </div>
                  <p className="text-xs text-text-secondary mb-3 leading-relaxed">
                    Display deposit requirement notes on public booking links.
                  </p>
                  {paidEnabled && (
                    <div className="flex items-center gap-2 bg-bg-primary p-2.5 rounded-lg border border-border/50">
                      <span className="text-sm font-bold text-text-primary">$</span>
                      <Input
                        type="number"
                        value={depositAmount}
                        onChange={(e) => setDepositAmount(e.target.value)}
                        className="w-24 h-8 text-sm font-semibold"
                      />
                      <span className="text-xs font-medium text-text-secondary ml-1 uppercase tracking-wide">
                        Deposit Amount
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* Round Robin */}
              <div className="flex items-start gap-4 p-4 rounded-xl border border-border bg-bg-secondary/50">
                <div className="w-10 h-10 rounded-full bg-purple-500/10 flex items-center justify-center text-purple-600 shrink-0">
                  <Users className="w-5 h-5" />
                </div>
                <div className="flex-1">
                  <div className="flex items-center justify-between mb-1.5">
                    <h4 className="font-bold text-sm text-text-primary">Round-Robin Assignment</h4>
                    <Switch checked={roundRobinEnabled} onCheckedChange={setRoundRobinEnabled} />
                  </div>
                  <p className="text-xs text-text-secondary leading-relaxed">
                    Evenly distribute new appointments across available sales team members.
                  </p>
                </div>
              </div>

              {/* AI Reminders */}
              <div className="flex items-start gap-4 p-4 rounded-xl border border-border bg-bg-secondary/50">
                <div className="w-10 h-10 rounded-full bg-emerald-500/10 flex items-center justify-center text-emerald-700 shrink-0">
                  <Sparkles className="w-5 h-5" />
                </div>
                <div className="flex-1">
                  <div className="flex items-center justify-between mb-1.5">
                    <h4 className="font-bold text-sm text-text-primary">Appointment Reminders</h4>
                    <Switch checked={aiRemindersEnabled} onCheckedChange={setAiRemindersEnabled} />
                  </div>
                  <p className="text-xs text-text-secondary leading-relaxed">
                    Trigger confirmation reminders via configured email/SMS workflows.
                  </p>
                </div>
              </div>
            </div>

            <div className="px-6 py-4 bg-bg-secondary/80 border-t border-border flex justify-end gap-3">
              <Button type="button" variant="ghost" onClick={() => setShowSettings(false)}>
                Cancel
              </Button>
              <Button type="button" onClick={handleSavePreferences}>
                Save Preferences
              </Button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
