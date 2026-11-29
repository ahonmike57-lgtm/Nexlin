"use client"

import * as React from "react"
import { useState, useRef, useEffect, useContext } from "react"
import { cn } from "@/lib/utils"

interface DropdownMenuContextValue {
  open: boolean
  setOpen: React.Dispatch<React.SetStateAction<boolean>>
}

const DropdownMenuContext = React.createContext<DropdownMenuContextValue | null>(
  null
)

function useDropdownMenuContext(component: string) {
  const ctx = useContext(DropdownMenuContext)
  if (!ctx) {
    throw new Error(`${component} must be used within a <DropdownMenu>`)
  }
  return ctx
}

export function DropdownMenu({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return

    const handleClickOutside = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) {
        setOpen(false)
      }
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false)
      }
    }

    document.addEventListener("mousedown", handleClickOutside)
    document.addEventListener("keydown", handleKeyDown)
    return () => {
      document.removeEventListener("mousedown", handleClickOutside)
      document.removeEventListener("keydown", handleKeyDown)
    }
  }, [open])

  return (
    <DropdownMenuContext.Provider value={{ open, setOpen }}>
      <div ref={ref} className="relative inline-block text-left">
        {children}
      </div>
    </DropdownMenuContext.Provider>
  )
}

export function DropdownMenuTrigger({
  children,
  asChild,
}: {
  children: React.ReactNode
  asChild?: boolean
}) {
  const { open, setOpen } = useDropdownMenuContext("DropdownMenuTrigger")

  if (asChild && React.isValidElement(children)) {
    const childProps = children.props as Record<string, any>
    return React.cloneElement(children as React.ReactElement<any>, {
      "aria-expanded": open,
      "aria-haspopup": "menu",
      onClick: (e: React.MouseEvent) => {
        setOpen((prev) => !prev)
        childProps.onClick?.(e)
      },
    })
  }

  return (
    <button
      type="button"
      aria-expanded={open}
      aria-haspopup="menu"
      onClick={() => setOpen((prev) => !prev)}
      className="cursor-pointer"
    >
      {children}
    </button>
  )
}

export function DropdownMenuContent({
  children,
  align = "start",
  className,
}: {
  children: React.ReactNode
  align?: "start" | "end"
  className?: string
}) {
  const { open } = useDropdownMenuContext("DropdownMenuContent")
  if (!open) return null

  return (
    <div
      role="menu"
      className={cn(
        "absolute z-50 mt-2 w-48 rounded-lg border border-border bg-bg-primary p-1 text-text-primary shadow-xl",
        align === "end" ? "right-0" : "left-0",
        className
      )}
    >
      {children}
    </div>
  )
}

export function DropdownMenuItem({
  children,
  className,
  onClick,
  disabled = false,
}: {
  children: React.ReactNode
  className?: string
  onClick?: (e: React.MouseEvent<HTMLButtonElement>) => void
  disabled?: boolean
}) {
  const { setOpen } = useDropdownMenuContext("DropdownMenuItem")

  return (
    <button
      type="button"
      role="menuitem"
      disabled={disabled}
      onClick={(e) => {
        if (disabled) return
        setOpen(false)
        onClick?.(e)
      }}
      className={cn(
        "flex w-full items-center rounded-md px-3 py-2 text-left text-sm text-text-primary transition-colors hover:bg-bg-secondary disabled:cursor-not-allowed disabled:opacity-50",
        className
      )}
    >
      {children}
    </button>
  )
}
