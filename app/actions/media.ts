"use server"

import { revalidatePath } from "next/cache"
import { unlink } from "fs/promises"
import path from "path"
import { db as prisma } from "@/lib/db"
import { requireTenantAuth } from "@/lib/permissions"

function validateMediaUrl(rawUrl: string, agencyId: string): string | null {
  const url = typeof rawUrl === "string" ? rawUrl.trim() : ""
  if (!url) return null

  if (url.startsWith("/uploads/")) {
    const normalized = path.posix.normalize(url)
    const expectedPrefix = `/uploads/${agencyId}/`
    if (!normalized.startsWith(expectedPrefix) || normalized.includes("..")) {
      return null
    }
    return normalized
  }

  if (url.startsWith("data:image/") || url.startsWith("https://") || url.startsWith("http://")) {
    return url
  }

  return null
}

export async function getMediaFiles(_agencyId?: string) {
  const auth = await requireTenantAuth("user")
  if (!auth.authorized || !auth.agencyId) {
    return { success: false, error: auth.error || "Unauthorized" }
  }

  try {
    const files = await prisma.mediaFile.findMany({
      where: { agencyId: auth.agencyId },
      orderBy: { createdAt: "desc" },
    })

    return { success: true, files }
  } catch (error) {
    console.error("Failed to fetch media files:", error)
    return { success: false, error: "Failed to fetch media files" }
  }
}

export async function uploadMediaFile(
  _agencyId: string,
  data: {
    name: string
    size: number
    type: string
    url: string
  }
) {
  const auth = await requireTenantAuth("member")
  if (!auth.authorized || !auth.agencyId) {
    return { success: false, error: auth.error || "Unauthorized" }
  }

  const safeUrl = validateMediaUrl(data?.url, auth.agencyId)
  if (!safeUrl) {
    return { success: false, error: "Invalid media URL for this workspace" }
  }

  const cleanName = typeof data?.name === "string" ? data.name.trim().slice(0, 200) : ""
  if (!cleanName) {
    return { success: false, error: "File name is required" }
  }

  try {
    const file = await prisma.mediaFile.create({
      data: {
        agencyId: auth.agencyId,
        name: cleanName,
        size: Number.isFinite(Number(data.size)) ? Math.max(0, Number(data.size)) : 0,
        type: typeof data.type === "string" ? data.type.slice(0, 120) : "application/octet-stream",
        url: safeUrl,
      },
    })

    revalidatePath("/media")
    return { success: true, file }
  } catch (error) {
    console.error("Failed to create media record:", error)
    return { success: false, error: "Failed to save media file" }
  }
}

export async function deleteMediaFile(fileId: string) {
  const auth = await requireTenantAuth("member")
  if (!auth.authorized || !auth.agencyId) {
    return { success: false, error: auth.error || "Unauthorized" }
  }

  try {
    const file = await prisma.mediaFile.findFirst({
      where: { id: fileId, agencyId: auth.agencyId },
    })

    if (!file) {
      return { success: false, error: "File not found" }
    }

    if (file.url.startsWith("/uploads/")) {
      const agencyUploadsRoot = path.resolve(process.cwd(), "public", "uploads", auth.agencyId)
      const targetPath = path.resolve(process.cwd(), "public", file.url.replace(/^\/+/, ""))
      if (targetPath.startsWith(agencyUploadsRoot + path.sep)) {
        await unlink(targetPath).catch(() => {})
      }
    }

    await prisma.mediaFile.deleteMany({
      where: {
        id: file.id,
        agencyId: auth.agencyId,
      },
    })

    revalidatePath("/media")
    return { success: true }
  } catch (error) {
    console.error("Failed to delete media file:", error)
    return { success: false, error: "Failed to delete media file" }
  }
}
