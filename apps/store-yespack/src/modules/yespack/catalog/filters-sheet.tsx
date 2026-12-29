"use client"

import { SlidersHorizontalIcon } from "lucide-react"
import { useState, type ReactNode } from "react"

import { Button } from "@facilecommerce/ui/components/button"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@facilecommerce/ui/components/sheet"

const seeProducts = (total: number) =>
  `Ver ${total} ${total === 1 ? "produto" : "produtos"}`

/**
 * O painel de filtros do celular, que vem de baixo. Os filtros dentro dele
 * são os links do `FiltersPanel`: cada toque navega, a página volta com as
 * novas contagens e o painel continua aberto até "Ver N produtos".
 */
export default function FiltersSheet({
  chosen,
  total,
  children,
}: {
  /** Quantos valores estão escolhidos. */
  chosen: number
  /** Produtos no resultado com os filtros atuais. */
  total: number
  children: ReactNode
}) {
  const [open, setOpen] = useState(false)

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button variant="outline" size="sm">
          <SlidersHorizontalIcon aria-hidden />
          {chosen > 0 ? `Filtrar (${chosen})` : "Filtrar"}
        </Button>
      </SheetTrigger>
      <SheetContent side="bottom" className="gap-0">
        <SheetHeader className="border-b border-border">
          <SheetTitle>Filtrar</SheetTitle>
          <SheetDescription className="sr-only">
            Escolha os filtros do catálogo.
          </SheetDescription>
        </SheetHeader>
        <div className="min-h-0 flex-1 overflow-y-auto p-4">{children}</div>
        <SheetFooter className="border-t border-border">
          <Button onClick={() => setOpen(false)}>{seeProducts(total)}</Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}
