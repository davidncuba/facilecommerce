"use client"

import {
  CircleCheckIcon,
  InfoIcon,
  Loader2Icon,
  OctagonXIcon,
  TriangleAlertIcon,
} from "lucide-react"
import * as React from "react"
import { cn } from "@facilecommerce/ui/lib/utils"
import { Toaster as Sonner, type ToasterProps } from "sonner"

// So tema claro: sem next-themes. As cores vem das variaveis do tema da loja.
function Toaster({ className, style, ...props }: ToasterProps) {
  return (
    <Sonner
      theme="light"
      className={cn("toaster group", className)}
      icons={{
        success: <CircleCheckIcon className="size-4 text-success" />,
        info: <InfoIcon className="size-4 text-ring" />,
        warning: <TriangleAlertIcon className="size-4 text-warning" />,
        error: <OctagonXIcon className="size-4 text-destructive" />,
        loading: <Loader2Icon className="size-4 animate-spin" />,
      }}
      style={
        {
          "--normal-bg": "var(--popover)",
          "--normal-text": "var(--popover-foreground)",
          "--normal-border": "var(--border)",
          "--border-radius": "var(--radius)",
          fontFamily: "var(--font-body)",
          ...style,
        } as React.CSSProperties
      }
      {...props}
    />
  )
}

export { toast } from "sonner"
export { Toaster }
