"use client"

import { SearchIcon, XIcon } from "lucide-react"
import { useRouter } from "next/navigation"
import { useEffect, useRef, useState, type FormEvent } from "react"

import { Button } from "@facilecommerce/ui/components/button"
import { Input } from "@facilecommerce/ui/components/input"
import { cn } from "@facilecommerce/ui/lib/utils"

const FORM_ID = "busca-cabecalho"

/**
 * Busca do cabeçalho: envia para `/produtos?q=`, sem sugestões. No celular um
 * ícone abre o campo abaixo da barra. Sem JS, o formulário faz o GET sozinho.
 */
export default function HeaderSearch() {
  const router = useRouter()
  const input = useRef<HTMLInputElement>(null)
  const [open, setOpen] = useState(false)

  useEffect(() => {
    if (open) {
      input.current?.focus()
    }
  }, [open])

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()

    const q = String(new FormData(event.currentTarget).get("q") ?? "").trim()
    if (!q) {
      return
    }

    setOpen(false)
    router.push(`/produtos?${new URLSearchParams({ q })}`)
  }

  return (
    <div className="ml-auto flex items-center sm:ml-0 sm:max-w-md sm:flex-1">
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="size-8 sm:hidden"
        aria-label={open ? "Fechar busca" : "Abrir busca"}
        aria-expanded={open}
        aria-controls={FORM_ID}
        onClick={() => setOpen((value) => !value)}
      >
        {open ? (
          <XIcon className="size-5" aria-hidden />
        ) : (
          <SearchIcon className="size-5" aria-hidden />
        )}
      </Button>
      <form
        id={FORM_ID}
        role="search"
        action="/produtos"
        onSubmit={submit}
        className={cn(
          "items-center gap-2",
          open
            ? "absolute inset-x-0 top-full flex border-b border-border bg-background p-3"
            : "hidden",
          "sm:static sm:flex sm:w-full sm:border-0 sm:bg-transparent sm:p-0"
        )}
      >
        <Input
          ref={input}
          type="search"
          name="q"
          aria-label="Buscar produtos"
          placeholder="Buscar embalagens"
          autoComplete="off"
          enterKeyHint="search"
          maxLength={100}
        />
        <Button
          type="submit"
          size="icon"
          className="shrink-0"
          aria-label="Buscar"
        >
          <SearchIcon aria-hidden />
        </Button>
      </form>
    </div>
  )
}
