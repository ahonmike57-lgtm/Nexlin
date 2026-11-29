export const dynamic = 'force-dynamic';
import { redirect } from "next/navigation"
import { getSession } from "@/lib/auth"
import { db } from "@/lib/db"
import CalendarClient from "./CalendarClient"
import { startOfWeek, endOfWeek, addDays, format } from "date-fns"
import { getActiveSubAccountId } from "@/app/actions/subaccounts"
import { getOrCreateAgency } from "@/app/actions/agency"

export default async function CalendarPage() {
  const session = await getSession()
  if (!session?.user?.id) {
    redirect("/login")
  }

  const agencyId = await getOrCreateAgency()

  // Fetch appointments across surrounding weeks (-30d to +90d) so week navigation shows scheduled items
  const now = new Date()
  const startDate = addDays(startOfWeek(now, { weekStartsOn: 1 }), -30)
  const endDate = addDays(endOfWeek(now, { weekStartsOn: 1 }), 90)

  const subAgencyId = await getActiveSubAccountId()
  const whereClause: any = {
    agencyId,
    startTime: {
      gte: startDate,
      lte: endDate,
    }
  }
  const contactWhereClause: any = { agencyId }
  
  if (subAgencyId) {
    whereClause.subAgencyId = subAgencyId
    contactWhereClause.subAgencyId = subAgencyId
  }

  const appointments = await db.appointment.findMany({
    where: whereClause,
    include: {
      contact: true
    },
    orderBy: {
      startTime: "asc"
    }
  })

  // Fetch contacts for the new appointment dropdown
  const contacts = await db.contact.findMany({
    where: contactWhereClause,
    select: { id: true, firstName: true, lastName: true }
  })

  return (
    <div className="h-full flex flex-col">
      <div className="flex items-center justify-between mb-4 sm:mb-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-text-primary">Calendar</h1>
          <p className="text-sm sm:text-base text-text-secondary mt-1">Manage your team&apos;s schedule and bookings.</p>
        </div>
      </div>

      <CalendarClient initialAppointments={appointments} contacts={contacts} agencyId={agencyId} />
    </div>
  )
}

