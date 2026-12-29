import HomeCategories from "./categories"
import Diferenciais from "./diferenciais"
import FeaturedSection from "./featured"
import type { HomeData } from "./load-home"
import WholesaleBlock from "./wholesale-block"

/** O único h1 da home é fixo: o destaque pode não existir. */
export const HOME_HEADING = "Yespack: embalagens que valorizam o seu produto"

export default function HomeContent({ data }: { data: HomeData }) {
  const { featured, categories, tiers, example } = data

  return (
    <div className="content-container flex flex-col gap-10 py-6 sm:gap-14 sm:py-10">
      <h1 className="sr-only">{HOME_HEADING}</h1>
      {featured && (
        <FeaturedSection title={featured.title} items={featured.items} />
      )}
      <HomeCategories categories={categories} />
      <WholesaleBlock tiers={tiers} example={example} />
      <Diferenciais />
    </div>
  )
}
