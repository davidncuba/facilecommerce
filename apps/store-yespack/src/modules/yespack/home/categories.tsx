import Link from "next/link"

import { cn } from "@facilecommerce/ui/lib/utils"
import { ChevronRight } from "lucide-react"

export type HomeCategory = { handle: string; name: string }

const FEATURED = ["docinhos", "ovo-de-colher"]
const SECOND = "caixas-para-presente"

/** Destaque, depois "caixas para presente" e as demais na ordem recebida. */
export function orderHomeCategories(categories: HomeCategory[]) {
  const featured = FEATURED.flatMap((handle) =>
    categories.filter((category) => category.handle === handle)
  )
  const second = categories.filter((category) => category.handle === SECOND)
  const rest = categories.filter(
    (category) =>
      !FEATURED.includes(category.handle) && category.handle !== SECOND
  )

  return { featured, second, rest }
}

function CategoryLink({
  category,
  size,
}: {
  category: HomeCategory
  size: "lg" | "md" | "sm"
}) {
  return (
    <Link
      href={`/categoria/${category.handle}`}
      prefetch={false}
      className={cn(
        "group flex items-center justify-between gap-2 rounded-lg border border-border font-heading font-bold text-foreground outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
        size === "lg" &&
          "min-h-28 bg-wholesale-muted p-5 text-xl hover:border-primary sm:min-h-40 sm:text-2xl",
        size === "md" && "min-h-16 bg-muted p-4 text-lg hover:border-primary",
        size === "sm" && "min-h-12 bg-background p-3 text-sm hover:bg-accent"
      )}
    >
      <span>{category.name}</span>
      <ChevronRight
        aria-hidden
        className="size-5 shrink-0 text-primary transition-transform group-hover:translate-x-0.5"
      />
    </Link>
  )
}

export default function HomeCategories({
  categories,
}: {
  categories: HomeCategory[]
}) {
  if (categories.length === 0) {
    return null
  }

  const { featured, second, rest } = orderHomeCategories(categories)

  return (
    <section aria-labelledby="home-categories" className="flex flex-col gap-3">
      <h2
        id="home-categories"
        className="font-heading text-xl font-bold text-foreground"
      >
        Categorias
      </h2>
      {featured.length > 0 && (
        <div
          data-testid="categories-featured"
          className="grid grid-cols-1 gap-3 sm:grid-cols-2"
        >
          {featured.map((category) => (
            <CategoryLink key={category.handle} category={category} size="lg" />
          ))}
        </div>
      )}
      {second.map((category) => (
        <CategoryLink key={category.handle} category={category} size="md" />
      ))}
      {rest.length > 0 && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {rest.map((category) => (
            <CategoryLink key={category.handle} category={category} size="sm" />
          ))}
        </div>
      )}
    </section>
  )
}
