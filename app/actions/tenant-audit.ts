"use server"

import { db } from "@/lib/db"
import { requireTenantAuth } from "@/lib/permissions"

export async function logTenantActivity(
  action: string,
  entityType: string,
  entityId?: string,
  details?: string
) {
  try {
    const auth = await requireTenantAuth("member")
    if (!auth.authorized || !auth.agencyId) return

    const cleanAction = typeof action === "string" ? action.trim().slice(0, 120) : ""
    const cleanEntity = typeof entityType === "string" ? entityType.trim().slice(0, 120) : ""
    if (!cleanAction || !cleanEntity) return

    await db.auditLog.create({
      data: {
        userId: auth.userId,
        action: cleanAction,
        entity: cleanEntity,
        entityId: typeof entityId === "string" ? entityId.trim().slice(0, 120) : "",
        details: typeof details === "string" ? details.trim().slice(0, 2000) : "",
      },
    })
  } catch (e) {
    console.error("Log tenant activity error:", e)
  }
}

export async function getTenantAuditLogs() {
  const auth = await requireTenantAuth("admin")
  if (!auth.authorized || !auth.agencyId) {
    return { success: false, error: auth.error || "Unauthorized" }
  }

  try {
    const logs = await db.auditLog.findMany({
      where: {
        user: {
          agencyId: auth.agencyId,
        },
      },
      take: 50,
      orderBy: { createdAt: "desc" },
      include: {
        user: { select: { name: true, email: true, role: true } },
      },
    })

    return { success: true, logs }
  } catch (error: any) {
    console.error("Get tenant audit logs error:", error)
    return { success: false, error: "Failed to fetch audit logs" }
  }
}
