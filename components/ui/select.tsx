"use client"

import * as React from "react"
import { Check, ChevronDown } from "lucide-react"
import { cn } from "@/lib/utils"

interface SelectContextValue {
  value: string
  open: boolean
  setOpen: React.Dispatch<React.SetStateAction<boolean>>
  disabled: boolean
  onSelect: (nextValue: string) => void
  labels: Map<string, React.ReactNode>
  registerTrigger: (node: HTMLButtonElement | null) => void
}

const SelectContext = React.createContext<SelectContextValue | null>(null)

function useSelectContext(component: string) {
  const ctx = React.useContext(SelectContext)
  if (!ctx) {
    throw new Error(`${component} must be used within a <Select>`)
  }
  return ctx
}

function collectSelectLabels(
  nodes: React.ReactNode,
  map: Map<string, React.ReactNode>
) {
  React.Children.forEach(nodes, (child) => {
    if (!React.isValidElement(child)) return
    const props = child.props as {
      value?: unknown
      children?: React.ReactNode
    }
    if (
      (child.type === SelectItem || typeof props.value === "string") &&
      typeof props.value === "string" &&
      props.children !== undefined
    ) {
      map.set(props.value, props.children)
    }
    if (props.children) {
      collectSelectLabels(props.children, map)
    }
  })
}

export interface SelectProps {
  value?: string
  defaultValue?: string
  onValueChange?: (value: string) => void
  disabled?: boolean
  children: React.ReactNode
  className?: string
}

export function Select({
  value,
  defaultValue = "",
  onValueChange,
  disabled = false,
  children,
  className,
}: SelectProps) {
  const [internalValue, setInternalValue] = React.useState(defaultValue)
  const [open, setOpen] = React.useState(false)
  const containerRef = React.useRef<HTMLDivElement>(null)
  const triggerRef = React.useRef<HTMLButtonElement | null>(null)
  const registerTrigger = React.useCallback((node: HTMLButtonElement | null) => {
    triggerRef.current = node
  }, [])

  const isControlled = value !== undefined
  const activeValue = isControlled ? value : internalValue

  const labels = React.useMemo(() => {
    const map = new Map<string, React.ReactNode>()
    collectSelectLabels(children, map)
    return map
  }, [children])

  React.useEffect(() => {
    if (!open) return

    const handleClickOutside = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false)
      }
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false)
        triggerRef.current?.focus()
      }
    }

    document.addEventListener("mousedown", handleClickOutside)
    document.addEventListener("keydown", handleKeyDown)
    return () => {
      document.removeEventListener("mousedown", handleClickOutside)
      document.removeEventListener("keydown", handleKeyDown)
    }
  }, [open])

  const onSelect = React.useCallback(
    (nextValue: string) => {
      if (!isControlled) {
        setInternalValue(nextValue)
      }
      onValueChange?.(nextValue)
      setOpen(false)
      triggerRef.current?.focus()
    },
    [isControlled, onValueChange]
  )

  return (
    <SelectContext.Provider
      value={{
        value: activeValue,
        open,
        setOpen,
        disabled,
        onSelect,
        labels,
        registerTrigger,
      }}
    >
      <div
        ref={containerRef}
        className={cn("relative w-full", className)}
        data-value={activeValue}
      >
        {children}
      </div>
    </SelectContext.Provider>
  )
}

export interface SelectTriggerProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  children?: React.ReactNode
}

export const SelectTrigger = React.forwardRef<
  HTMLButtonElement,
  SelectTriggerProps
>(({ className, children, disabled, onClick, ...props }, ref) => {
  const ctx = useSelectContext("SelectTrigger")
  const isDisabled = Boolean(disabled || ctx.disabled)
  const localRef = React.useRef<HTMLButtonElement | null>(null)

  React.useImperativeHandle(ref, () => localRef.current as HTMLButtonElement)

  const handleRef = React.useCallback(
    (node: HTMLButtonElement | null) => {
      localRef.current = node
      ctx.registerTrigger(node)
    },
    [ctx]
  )

  return (
    <button
      ref={handleRef}
      type="button"
      role="combobox"
      aria-expanded={ctx.open}
      aria-haspopup="listbox"
      disabled={isDisabled}
      onClick={(e) => {
        if (!isDisabled) {
          ctx.setOpen((prev) => !prev)
        }
        onClick?.(e)
      }}
      className={cn(
        "flex h-10 w-full items-center justify-between gap-2 rounded-md border border-input bg-bg-primary px-3 py-2 text-sm text-text-primary ring-offset-background focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50",
        className
      )}
      {...props}
    >
      <span className="truncate text-left flex-1">{children}</span>
      <ChevronDown
        className={cn(
          "h-4 w-4 opacity-60 shrink-0 transition-transform duration-150",
          ctx.open && "rotate-180"
        )}
      />
    </button>
  )
})
SelectTrigger.displayName = "SelectTrigger"

export interface SelectValueProps {
  placeholder?: string
  className?: string
}

export function SelectValue({ placeholder, className }: SelectValueProps) {
  const ctx = useSelectContext("SelectValue")
  const resolved = ctx.value ? ctx.labels.get(ctx.value) ?? ctx.value : null

  if (resolved !== null && resolved !== undefined && resolved !== "") {
    return <span className={cn("truncate", className)}>{resolved}</span>
  }

  return (
    <span className={cn("text-text-secondary truncate", className)}>
      {placeholder || "Select..."}
    </span>
  )
}

export interface SelectContentProps
  extends React.HTMLAttributes<HTMLDivElement> {
  children: React.ReactNode
}

export function SelectContent({
  children,
  className,
  ...props
}: SelectContentProps) {
  const ctx = useSelectContext("SelectContent")
  if (!ctx.open) return null

  return (
    <div
      role="listbox"
      className={cn(
        "absolute left-0 right-0 z-50 mt-1 max-h-60 overflow-y-auto rounded-lg border border-border bg-bg-primary p-1 shadow-xl text-text-primary custom-scrollbar",
        className
      )}
      {...props}
    >
      {children}
    </div>
  )
}

export interface SelectItemProps
  extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "value"> {
  value: string
  disabled?: boolean
  children: React.ReactNode
}

export function SelectItem({
  children,
  value,
  disabled = false,
  className,
  onClick,
  ...props
}: SelectItemProps) {
  const ctx = useSelectContext("SelectItem")
  const isSelected = ctx.value === value

  return (
    <button
      type="button"
      role="option"
      aria-selected={isSelected}
      disabled={disabled}
      data-value={value}
      onClick={(e) => {
        if (disabled) return
        ctx.onSelect(value)
        onClick?.(e)
      }}
      className={cn(
        "flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-2 text-left text-sm transition-colors",
        isSelected
          ? "bg-primary/10 text-primary font-medium"
          : "text-text-primary hover:bg-bg-secondary",
        disabled && "opacity-50 cursor-not-allowed hover:bg-transparent",
        className
      )}
      {...props}
    >
      <span className="truncate">{children}</span>
      {isSelected && <Check className="h-3.5 w-3.5 text-primary shrink-0" />}
    </button>
  )
}
