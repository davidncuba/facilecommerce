import Link from "next/link"

import { Button } from "@facilecommerce/ui/components/button"
import { formatMoney } from "@facilecommerce/ui/lib/money"
import { STORE_CURRENCY, STORE_LOCALE } from "@lib/yespack/region-constants"
import type { StoreTier } from "@lib/yespack/wholesale"

export type SavingsExample = {
  quantity: number
  baseAmount: number
  tierAmount: number
}

const money = (amount: number) =>
  formatMoney(amount, STORE_CURRENCY, STORE_LOCALE)

// Centavos inteiros: 2,5 × 50 - 2,25 × 50 sem erro de ponto flutuante.
const toCents = (amount: number) => Math.round(amount * 100)

const tierRange = ({ minQuantity, maxQuantity }: StoreTier) =>
  maxQuantity === null
    ? `a partir de ${minQuantity} caixas`
    : `de ${minQuantity} a ${maxQuantity} caixas`

/** Bloco curto de atacado da home. Sem faixas (flag desligada), some. */
export default function WholesaleBlock({
  tiers,
  example,
}: {
  tiers: StoreTier[]
  example: SavingsExample | null
}) {
  if (tiers.length === 0) {
    return null
  }

  const base = example ? toCents(example.baseAmount) * example.quantity : 0
  const tier = example ? toCents(example.tierAmount) * example.quantity : 0
  const showExample = example !== null && tier < base

  return (
    <section
      aria-labelledby="home-wholesale"
      className="flex flex-col gap-4 rounded-lg bg-wholesale-muted p-5 sm:p-8"
    >
      <h2
        id="home-wholesale"
        className="font-heading text-xl font-bold text-wholesale sm:text-2xl"
      >
        Atacado: a partir de {tiers[0].minQuantity} caixas você paga menos
      </h2>
      <ul className="flex flex-col gap-1 text-sm text-foreground">
        {tiers.map((item) => (
          <li key={item.minQuantity}>
            <span className="font-heading font-bold tabular-nums text-wholesale">
              {item.discountPercent}% de desconto
            </span>{" "}
            {tierRange(item)}
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted-foreground">
        Os percentuais são da loja e o desconto pode variar por produto.
      </p>
      {showExample && (
        <p
          data-testid="wholesale-example"
          className="text-sm text-foreground tabular-nums"
        >
          Exemplo: {example.quantity} caixas sairiam por {money(base / 100)} no
          preço base e saem por {money(tier / 100)} no atacado, uma{" "}
          <strong className="font-heading text-wholesale">
            economia de {money((base - tier) / 100)}
          </strong>
          .
        </p>
      )}
      <Button asChild className="self-start">
        <Link href="/atacado" prefetch={false}>
          Ver condições de atacado
        </Link>
      </Button>
    </section>
  )
}
