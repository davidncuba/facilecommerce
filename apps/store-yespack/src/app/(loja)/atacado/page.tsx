import { Metadata } from "next"

import { getStoreTiers, type StoreTier } from "@lib/yespack/wholesale"
import AtacadoContent from "@modules/yespack/atacado/atacado-content"
import { loadSavingsExample } from "@modules/yespack/home/load-home"

// Se a API falhar, a página fica como com a flag desligada: não mostra
// condições que o servidor não confirma.
const loadTiers = (): Promise<StoreTier[]> =>
  getStoreTiers().catch((error: unknown) => {
    console.error("[atacado] faixas indisponíveis:", error)
    return []
  })

export async function generateMetadata(): Promise<Metadata> {
  const alternates = { canonical: "/atacado" }

  // Só fala de atacado quando a loja tem faixas (flag ligada).
  return (await loadTiers()).length > 0
    ? {
        title: "Atacado",
        description:
          "Desconto por faixa de quantidade nas embalagens Yespack: veja as faixas de atacado e as condições.",
        alternates,
      }
    : {
        title: "Condições de compra",
        description:
          "Condições de compra das embalagens Yespack e pedido de orçamento.",
        alternates,
      }
}

export default async function AtacadoPage() {
  const tiers = await loadTiers()
  const example =
    tiers.length === 0
      ? null
      : await loadSavingsExample().catch((error: unknown) => {
          console.error("[atacado] exemplo de economia escondido:", error)
          return null
        })

  return <AtacadoContent tiers={tiers} example={example} />
}
