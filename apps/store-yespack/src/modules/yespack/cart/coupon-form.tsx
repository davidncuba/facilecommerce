"use client"

import { Badge } from "@facilecommerce/ui/components/badge"
import { Button } from "@facilecommerce/ui/components/button"
import { Input } from "@facilecommerce/ui/components/input"
import { notifyCartUpdated } from "@lib/util/cart-events"
import { cartErrorMessage } from "@lib/yespack/cart-messages"
import { X } from "lucide-react"
import { useRouter } from "next/navigation"
import { useState, useTransition } from "react"

import { applyCouponAction, removeCouponAction } from "./actions"

const NOT_APPLIED = "cupom não se aplica a itens em atacado"

const failed = (error: unknown) => ({
  ok: false as const,
  message: cartErrorMessage(error),
})

/** Cupons do carrinho: aplicar um código e remover os aplicados. */
export default function CouponForm({ codes }: { codes: string[] }) {
  const router = useRouter()
  const [code, setCode] = useState("")
  const [notice, setNotice] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  const done = () => {
    router.refresh()
    notifyCartUpdated()
  }

  const apply = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const typed = code.trim()

    if (!typed || pending) {
      return
    }

    setNotice(null)
    startTransition(async () => {
      const result = await applyCouponAction({
        code: typed,
        current: codes,
      }).catch(failed)

      if (!result.ok) {
        setNotice(result.message)
        return
      }

      setCode("")
      setNotice(result.applied ? null : NOT_APPLIED)
      done()
    })
  }

  const remove = (applied: string) => {
    if (pending) {
      return
    }

    setNotice(null)
    startTransition(async () => {
      const result = await removeCouponAction(applied).catch(failed)

      if (result.ok) {
        done()
      } else {
        setNotice(result.message)
      }
    })
  }

  return (
    <div className="flex flex-col gap-3">
      <form onSubmit={apply} className="flex gap-2">
        <Input
          aria-label="Cupom"
          placeholder="Cupom de desconto"
          value={code}
          onChange={(event) => setCode(event.target.value)}
          autoCapitalize="characters"
        />
        <Button type="submit" variant="outline" disabled={pending}>
          Aplicar
        </Button>
      </form>

      {codes.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {codes.map((applied) => (
            <li key={applied}>
              <Badge variant="secondary" className="gap-1 pr-1">
                {applied}
                <button
                  type="button"
                  aria-label={`Remover cupom ${applied}`}
                  disabled={pending}
                  onClick={() => remove(applied)}
                  className="rounded-sm p-0.5 hover:bg-background/60 disabled:opacity-50"
                >
                  <X className="size-3" aria-hidden />
                </button>
              </Badge>
            </li>
          ))}
        </ul>
      )}

      <p
        role="status"
        aria-live="polite"
        className="text-sm font-medium text-destructive empty:hidden"
      >
        {notice}
      </p>
    </div>
  )
}
