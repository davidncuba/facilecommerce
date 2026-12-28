import { Suspense } from "react"

import { Button } from "@facilecommerce/ui/components/button"
import { UserRound } from "lucide-react"

import LocalizedClientLink from "@modules/common/components/localized-client-link"
import CartButton from "@modules/layout/components/cart-button"
import { CartTrigger } from "@modules/layout/components/cart-dropdown"
import Logo from "@modules/layout/components/logo"
import Search from "@modules/layout/components/search"
import SideMenu from "@modules/layout/components/side-menu"
import { STORE_SECTIONS } from "@modules/layout/nav-items"

export default function Nav() {
  return (
    <div className="sticky inset-x-0 top-0 z-50">
      <header className="border-b border-border bg-background">
        <nav
          aria-label="Principal"
          className="content-container flex h-16 items-center gap-2 lg:gap-8"
        >
          <div className="flex items-center lg:hidden">
            <SideMenu />
          </div>

          <Logo className="h-7 w-auto sm:h-8" data-testid="nav-store-link" />

          <ul className="hidden items-center gap-6 lg:flex">
            {STORE_SECTIONS.map((section) => (
              <li key={section.href}>
                <LocalizedClientLink
                  href={section.href}
                  prefetch={section.prefetch}
                  className="font-heading text-sm font-semibold text-foreground transition-colors hover:text-primary"
                >
                  {section.label}
                </LocalizedClientLink>
              </li>
            ))}
          </ul>

          <div className="ml-auto flex items-center gap-1">
            <Search />
            <Button
              asChild
              variant="ghost"
              size="icon"
              className="hidden lg:inline-flex"
            >
              <LocalizedClientLink
                href="/account"
                aria-label="Minha conta"
                data-testid="nav-account-link"
              >
                <UserRound className="size-5" aria-hidden />
              </LocalizedClientLink>
            </Button>
            <Suspense fallback={<CartTrigger count={0} />}>
              <CartButton />
            </Suspense>
          </div>
        </nav>
      </header>
    </div>
  )
}
