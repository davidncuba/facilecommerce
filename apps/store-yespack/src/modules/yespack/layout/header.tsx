import Link from "next/link"

import { Button } from "@facilecommerce/ui/components/button"
import { getStoreNavigation } from "@lib/yespack/navigation"
import Logo from "@modules/layout/components/logo"

import CartLink from "./cart-link"

const linkClass =
  "whitespace-nowrap font-heading text-sm font-semibold text-foreground transition-colors hover:text-primary"

export default async function Header() {
  const { categories, wholesale } = await getStoreNavigation()

  return (
    <div className="sticky inset-x-0 top-0 z-50">
      <header className="border-b border-border bg-background">
        <div className="content-container flex h-16 items-center gap-2 lg:gap-6">
          <Logo className="h-6 w-auto sm:h-8" data-testid="nav-store-link" />

          <nav
            aria-label="Seções"
            className="ml-auto flex min-w-0 items-center sm:gap-1"
          >
            {wholesale && (
              <Button
                asChild
                variant="ghost"
                size="sm"
                className="px-2 sm:px-3"
              >
                <Link href="/atacado" prefetch={false} className={linkClass}>
                  Atacado
                </Link>
              </Button>
            )}
            <Button asChild variant="ghost" size="sm" className="px-2 sm:px-3">
              <Link
                href="/personalizadas"
                prefetch={false}
                className={linkClass}
              >
                Personalizadas
              </Link>
            </Button>
            <CartLink />
          </nav>
        </div>

        {categories.length > 0 && (
          <nav aria-label="Categorias" className="border-t border-border">
            <ul className="content-container no-scrollbar flex h-11 items-center gap-6 overflow-x-auto">
              {categories.map((category) => (
                <li key={category.href}>
                  <Link
                    href={category.href}
                    prefetch={false}
                    className={linkClass}
                  >
                    {category.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        )}
      </header>
    </div>
  )
}
