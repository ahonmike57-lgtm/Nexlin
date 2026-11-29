"use server"

import crypto from "crypto"
import { db } from "@/lib/db"
import { getSession } from "@/lib/auth"
import { redirect } from "next/navigation"

export async function getOrCreateAgency() {
  const session = await getSession()
  if (!session?.user?.id) {
    throw new Error("Unauthorized")
  }

  const sessionUser = session.user as any
  if (sessionUser.isImpersonating && sessionUser.agencyId) {
    return sessionUser.agencyId as string
  }

  if (sessionUser.isPlatformAdmin) {
    redirect("/platform")
  }

  const userId = session.user.id

  const existingUser = await db.user.findUnique({
    where: { id: userId },
    include: { agency: true },
  })

  if (!existingUser) {
    throw new Error("User not found")
  }

  if (existingUser.agencyId && existingUser.agency) {
    return existingUser.agency.id
  }

  return db.$transaction(async (tx) => {
    const freshUser = await tx.user.findUnique({
      where: { id: userId },
      select: { id: true, name: true, agencyId: true },
    })

    if (!freshUser) {
      throw new Error("User not found")
    }

    if (freshUser.agencyId) {
      return freshUser.agencyId
    }

    let platform = await tx.platform.findFirst()
    if (!platform) {
      platform = await tx.platform.create({
        data: { name: "NEXLIN GHL" },
      })
    }

    const subdomain = `agency-${crypto.randomBytes(6).toString("hex")}`
    const agency = await tx.agency.create({
      data: {
        name: `${freshUser.name || "My"} Agency`,
        subdomain,
        platformId: platform.id,
      },
    })

    await tx.user.update({
      where: { id: userId },
      data: { agencyId: agency.id },
    })

    return agency.id
  })
}
