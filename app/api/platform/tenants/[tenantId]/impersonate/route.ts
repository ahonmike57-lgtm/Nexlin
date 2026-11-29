import { db } from "@/lib/db"
import { logImpersonationStart, requirePlatformAuth } from "@/lib/permissions"
import { NextResponse } from "next/server"

export async function POST(
  req: Request,
  { params }: { params: Promise<{ tenantId: string }> }
) {
  try {
    const auth = await requirePlatformAuth(["owner", "developer", "support"])
    if (!auth.authorized) {
      return NextResponse.json({ error: "Forbidden: Not an authorized platform admin" }, { status: 403 })
    }

    const { tenantId } = await params
    const tenant = await db.agency.findUnique({
      where: { id: tenantId },
    })

    if (!tenant) {
      return NextResponse.json({ error: "Tenant not found" }, { status: 404 })
    }

    const forwarded = req.headers.get("x-forwarded-for")
    const ipAddress = forwarded ? forwarded.split(",")[0].trim() : undefined

    const log = await logImpersonationStart({
      adminId: auth.admin.id,
      adminEmail: auth.admin.email,
      adminRole: auth.role,
      agencyId: tenant.id,
      reason: "Platform admin impersonation authorized via API",
      ipAddress,
    })

    return NextResponse.json({
      success: true,
      logId: log?.id || null,
      message: "Impersonation authorized",
    })
  } catch (error: any) {
    console.error("Impersonation error:", error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}
