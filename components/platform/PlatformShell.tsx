"use client"

import { ReactNode, useEffect, useState } from "react"
import { usePathname } from "next/navigation"
import { Menu, X } from "lucide-react"
import { PlatformSidebar } from "./PlatformSidebar"

export function PlatformShell({ children }: { children: ReactNode }) {
  const pathname = usePathname()
  const [mobileNavOpen, setMobileNavOpen] = useState(false)

  useEffect(() => {
    setMobileNavOpen(false)
  }, [pathname])

  useEffect(() => {
    if (!mobileNavOpen) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileNavOpen(false)
    }
    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [mobileNavOpen])

  return (
    <div className="flex h-screen bg-bg-secondary overflow-hidden text-text-primary">
      {/* Desktop Sidebar */}
      <aside className="w-64 bg-bg-primary border-r border-border hidden md:flex flex-col z-10 shrink-0">
        <PlatformSidebar />
      </aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <>
          <div
            className="fixed inset-0 z-[60] bg-black/50 backdrop-blur-xs md:hidden"
            onClick={() => setMobileNavOpen(false)}
            aria-hidden="true"
          />
          <aside className="fixed inset-y-0 left-0 z-[70] w-72 max-w-[85vw] bg-bg-primary border-r border-border flex flex-col shadow-2xl md:hidden">
            <div className="flex justify-end p-2 border-b border-border md:hidden">
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                aria-label="Close platform menu"
                className="p-1.5 rounded-lg text-text-secondary hover:bg-bg-secondary hover:text-text-primary"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 min-h-0">
              <PlatformSidebar onNavigate={() => setMobileNavOpen(false)} />
            </div>
          </aside>
        </>
      )}

      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 bg-bg-primary border-b border-border flex items-center justify-between px-4 sm:px-6 z-[50] relative gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open platform menu"
              className="md:hidden p-2 -ml-1 rounded-lg text-text-secondary hover:bg-bg-secondary hover:text-text-primary shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h2 className="text-base sm:text-lg font-bold text-text-primary truncate">
              Platform Administration
            </h2>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">
          <div className="max-w-7xl mx-auto">{children}</div>
        </main>
      </div>
    </div>
  )
}
