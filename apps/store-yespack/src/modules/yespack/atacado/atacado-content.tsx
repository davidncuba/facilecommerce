import Link from "next/link"

import { Button } from "@facilecommerce/ui/components/button"
import type { StoreTier } from "@lib/yespack/wholesale"
import {
  SavingsExampleLine,
  WholesaleTierList,
  type SavingsExample,
} from "@modules/yespack/home/wholesale-block"

const CONDITIONS = [
  "Cada produto tem seu mínimo e seu múltiplo de venda, informados na página do produto.",
  "O preço é por caixa: ao chegar numa faixa, o preço da faixa vale para todas as caixas do item no carrinho.",
  "Atacado e promoção não se somam: vale o menor preço.",
  "Cupons não se aplicam a itens em atacado.",
]

function QuoteCall() {
  return (
    <section
      aria-labelledby="atacado-orcamento"
      className="flex flex-col gap-3 rounded-lg border border-border p-5 sm:p-8"
    >
      <h2
        id="atacado-orcamento"
        className="font-heading text-lg font-bold text-foreground"
      >
        Precisa de algo sob medida?
      </h2>
      <p className="text-sm text-muted-foreground">
        Para caixas com a sua marca ou medidas especiais, peça um orçamento.
      </p>
      <Button asChild className="self-start">
        <Link href="/personalizadas" prefetch={false}>
          Pedir orçamento
        </Link>
      </Button>
    </section>
  )
}

/** Conteúdo de `/atacado`. Sem faixas (flag desligada), só o orçamento. */
export default function AtacadoContent({
  tiers,
  example,
}: {
  tiers: StoreTier[]
  example: SavingsExample | null
}) {
  if (tiers.length === 0) {
    return (
      <div className="content-container flex max-w-3xl flex-col gap-6 py-8 sm:py-12">
        <h1 className="font-heading text-2xl font-bold text-foreground sm:text-3xl">
          Condições de compra
        </h1>
        <p className="text-base text-foreground">
          No momento não há condições de atacado.
        </p>
        <QuoteCall />
      </div>
    )
  }

  return (
    <div className="content-container flex max-w-3xl flex-col gap-8 py-8 sm:py-12">
      <header className="flex flex-col gap-2">
        <h1 className="font-heading text-2xl font-bold text-foreground sm:text-3xl">
          Atacado
        </h1>
        <p className="text-base text-muted-foreground">
          A partir de {tiers[0].minQuantity} caixas do mesmo item você paga
          menos por caixa.
        </p>
      </header>

      <section
        aria-labelledby="atacado-faixas"
        className="flex flex-col gap-4 rounded-lg bg-wholesale-muted p-5 sm:p-8"
      >
        <h2
          id="atacado-faixas"
          className="font-heading text-xl font-bold text-wholesale"
        >
          Faixas de desconto
        </h2>
        <WholesaleTierList tiers={tiers} />
        <SavingsExampleLine example={example} />
      </section>

      <section
        aria-labelledby="atacado-condicoes"
        className="flex flex-col gap-3"
      >
        <h2
          id="atacado-condicoes"
          className="font-heading text-xl font-bold text-foreground"
        >
          Condições
        </h2>
        <ul className="flex list-disc flex-col gap-2 pl-5 text-sm text-foreground">
          {CONDITIONS.map((condition) => (
            <li key={condition}>{condition}</li>
          ))}
        </ul>
      </section>

      <QuoteCall />
    </div>
  )
}
