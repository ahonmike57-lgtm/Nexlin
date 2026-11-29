"use server"

import { db } from "@/lib/db"
import { encryptConfig } from "@/lib/encryption"
import { requireTenantAuth } from "@/lib/permissions"
import { revalidatePath } from "next/cache"

export async function installApp(appId: string, config?: unknown) {
  const auth = await requireTenantAuth("admin")
  if (!auth.authorized || !auth.agencyId) {
    return { success: false, error: auth.error || "Unauthorized" }
  }

  try {
    const encryptedConfig =
      config !== undefined && config !== null
        ? encryptConfig(typeof config === "string" ? config : JSON.stringify(config))
        : undefined

    const install = await db.tenantApp.create({
      data: {
        agencyId: auth.agencyId, // always from session, never from client
        appId,
        installedBy: auth.isImpersonating || auth.session?.user?.isPlatformAdmin ? null : auth.userId,
        config: encryptedConfig,
      },
    })
    revalidatePath("/marketplace")
    return {
      success: true,
      install: {
        ...install,
        config: install.config ? "***ENCRYPTED***" : null,
      },
    }
  } catch (error: any) {
    if (error.code === "P2002") {
      return { success: false, error: "App is already installed." }
    }
    return { success: false, error: "Failed to install app" }
  }
}

export async function uninstallApp(appId: string) {
  const auth = await requireTenantAuth("admin")
  if (!auth.authorized || !auth.agencyId) {
    return { success: false, error: auth.error || "Unauthorized" }
  }

  try {
    await db.tenantApp.deleteMany({
      where: {
        agencyId: auth.agencyId, // always from session — prevents cross-tenant uninstall
        appId,
      },
    })
    revalidatePath("/marketplace")
    return { success: true }
  } catch (error) {
    console.error("Failed to uninstall app:", error)
    return { success: false, error: "Failed to uninstall app" }
  }
}
