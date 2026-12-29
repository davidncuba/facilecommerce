"use client"

import { Badge } from "@facilecommerce/ui/components/badge"
import { Button } from "@facilecommerce/ui/components/button"
import { retrieveCart } from "@lib/data/cart"
import { CART_UPDATED_EVENT } from "@lib/util/cart-events"
import { ShoppingCart } from "lucide-react"
import Link from "next/link"
import { useEffect, useState } from "react"

/**
 * Link para `/carrinho` com a contagem de itens. A contagem vem do navegador
 * (cookie `_medusa_cart_id`), para o cabeçalho não tornar dinâmica toda página.
 */
export default function CartLink() {
  const [count, setCount] = useState(0)

  useEffect(() => {
    const load = () =>
      retrieveCart(undefined, "id,*items")
        .then((cart) =>
          setCount(
            cart?.items?.reduce((total, item) => total + item.quantity, 0) ?? 0
          )
        )
        .catch(() => {})

    load()
    window.addEventListener(CART_UPDATED_EVENT, load)
    return () => window.removeEventListener(CART_UPDATED_EVENT, load)
  }, [])

  return (
    <Button asChild variant="ghost" size="icon" className="relative">
      <Link
        href="/carrinho"
        aria-label={`Carrinho, ${count} ${count === 1 ? "item" : "itens"}`}
        data-testid="nav-cart-link"
      >
        <ShoppingCart className="size-6" aria-hidden />
        {count > 0 && (
          <Badge
            className="absolute right-0 top-0 h-5 min-w-5 rounded-full px-1 font-semibold tabular-nums"
            data-testid="nav-cart-count"
          >
            {count > 99 ? "99+" : count}
          </Badge>
        )}
      </Link>
    </Button>
  )
}
