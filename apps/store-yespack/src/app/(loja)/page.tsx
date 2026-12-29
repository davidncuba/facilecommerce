import { Metadata } from "next"

import { getBaseURL } from "@lib/util/env"
import { organizationJsonLd, websiteJsonLd } from "@lib/yespack/seo/json-ld"
import JsonLd from "@lib/yespack/seo/json-ld-script"
import { STORE_NAME } from "@lib/yespack/store-constants"
import { isWholesaleEnabled } from "@lib/yespack/wholesale"
import HomeContent from "@modules/yespack/home/home-content"
import { loadHome } from "@modules/yespack/home/load-home"

const DESCRIPTION = "Embalagens para docinhos, ovos de colher e presentes."

export async function generateMetadata(): Promise<Metadata> {
  // Só fala de atacado quando a loja tem faixas (flag ligada).
  const wholesale = await isWholesaleEnabled()

  return {
    // O modelo do título do layout não vale para a página do mesmo segmento.
    title: `${STORE_NAME} | Embalagens que valorizam o seu produto`,
    description: wholesale
      ? `${DESCRIPTION} Desconto no atacado.`
      : DESCRIPTION,
    alternates: { canonical: "/" },
  }
}

export default async function HomePage() {
  const origin = getBaseURL().replace(/\/$/, "")

  return (
    <>
      <JsonLd data={organizationJsonLd({ name: STORE_NAME, origin })} />
      <JsonLd data={websiteJsonLd(origin)} />
      <HomeContent data={await loadHome()} />
    </>
  )
}
