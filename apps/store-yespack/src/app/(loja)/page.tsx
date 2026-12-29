import { Metadata } from "next"

import HomeCategories from "@modules/yespack/home/categories"
import Diferenciais from "@modules/yespack/home/diferenciais"
import FeaturedSection from "@modules/yespack/home/featured"
import { loadHome } from "@modules/yespack/home/load-home"
import WholesaleBlock from "@modules/yespack/home/wholesale-block"

export const metadata: Metadata = {
  title: "Yespack | Embalagens que valorizam o seu produto",
  description:
    "Embalagens para docinhos, ovos de colher e presentes, com preço de fábrica e desconto no atacado.",
}

export default async function HomePage() {
  const { featured, categories, tiers, example } = await loadHome()

  return (
    <div className="content-container flex flex-col gap-10 py-6 sm:gap-14 sm:py-10">
      {featured && (
        <FeaturedSection title={featured.title} items={featured.items} />
      )}
      <HomeCategories categories={categories} />
      <WholesaleBlock tiers={tiers} example={example} />
      <Diferenciais />
    </div>
  )
}
