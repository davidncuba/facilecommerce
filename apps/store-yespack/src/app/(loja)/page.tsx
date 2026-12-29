import { Metadata } from "next"

import { isWholesaleEnabled } from "@lib/yespack/wholesale"
import HomeContent from "@modules/yespack/home/home-content"
import { loadHome } from "@modules/yespack/home/load-home"

const DESCRIPTION = "Embalagens para docinhos, ovos de colher e presentes."

export async function generateMetadata(): Promise<Metadata> {
  // Só fala de atacado quando a loja tem faixas (flag ligada).
  const wholesale = await isWholesaleEnabled()

  return {
    title: "Yespack | Embalagens que valorizam o seu produto",
    description: wholesale
      ? `${DESCRIPTION} Desconto no atacado.`
      : DESCRIPTION,
  }
}

export default async function HomePage() {
  return <HomeContent data={await loadHome()} />
}
