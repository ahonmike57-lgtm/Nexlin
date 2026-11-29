import Link from "next/link"
import { getSession } from "@/lib/auth"
import { redirect } from "next/navigation"
import { PlatformShell } from "@/components/platform/PlatformShell"

export default async function PlatformLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const session = await getSession()

  // Strict role protection: Must be a logged-in platform admin
  if (!session || !session.user || !(session.user as any).isPlatformAdmin) {
    redirect("/login")
  }

  try {
    return <PlatformShell>{children}</PlatformShell>
  } catch (e: any) {
    if (e?.digest?.includes("NEXT_REDIRECT") || e?.message?.includes("NEXT_REDIRECT")) {
      throw e
    }
    console.error("PlatformLayout error:", e)

    return (
      <div className="p-8 bg-bg-secondary min-h-screen flex flex-col items-center justify-center">
        <div className="max-w-md w-full p-6 rounded-xl bg-bg-primary border border-border shadow-soft text-center space-y-3">
          <h2 className="font-bold text-lg text-text-primary">Unable to load Platform Admin</h2>
          <p className="text-sm text-text-secondary">
            An unexpected error occurred while initializing this workspace.
          </p>
          <Link
            href="/login"
            className="inline-flex items-center justify-center px-4 py-2 rounded-lg bg-primary text-white text-sm font-medium hover:bg-primary-hover transition-colors"
          >
            Return to Login
          </Link>
        </div>
      </div>
    )
  }
}
