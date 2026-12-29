import Link from "next/link"

import { type NavLink, getStoreNavigation } from "@lib/yespack/navigation"
import Logo from "@modules/layout/components/logo"

const SLOGAN = "Embalagens que valorizam o seu produto."

const POLICIES: NavLink[] = [
  { label: "Privacidade", href: "/politicas/privacidade" },
  { label: "Entregas", href: "/politicas/entregas" },
  { label: "Trocas e devoluções", href: "/politicas/trocas" },
  { label: "Condições de venda", href: "/politicas/condicoes" },
]

const linkClass =
  "text-sm text-muted-foreground transition-colors hover:text-foreground"

function FooterColumn({ title, links }: { title: string; links: NavLink[] }) {
  return (
    <div className="flex flex-col gap-3">
      <h2 className="font-heading text-sm font-bold text-foreground">
        {title}
      </h2>
      <ul className="flex flex-col gap-2">
        {links.map((link) => (
          <li key={link.href}>
            <Link href={link.href} prefetch={false} className={linkClass}>
              {link.label}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}

export default async function Footer() {
  const { categories, wholesale } = await getStoreNavigation()

  const store: NavLink[] = [
    { label: "Todos os produtos", href: "/produtos" },
    ...(wholesale ? [{ label: "Atacado", href: "/atacado" }] : []),
    { label: "Personalizadas", href: "/personalizadas" },
    { label: "Sobre", href: "/sobre" },
  ]

  return (
    <footer className="w-full border-t border-border bg-muted">
      <div className="content-container flex flex-col gap-10 py-12">
        <div className="flex flex-col gap-10 lg:flex-row lg:justify-between">
          <div className="flex max-w-xs flex-col gap-3">
            <Logo variant="mono-dark" className="h-8 w-auto" />
            <p className="text-sm text-muted-foreground">{SLOGAN}</p>
          </div>

          <div className="grid grid-cols-2 gap-8 sm:grid-cols-3 lg:gap-16">
            {categories.length > 0 && (
              <FooterColumn title="Categorias" links={categories} />
            )}
            <FooterColumn title="Loja" links={store} />
            <FooterColumn title="Políticas" links={POLICIES} />
          </div>
        </div>

        <p className="border-t border-border pt-6 text-xs text-muted-foreground">
          © {new Date().getFullYear()} Yespack. Todos os direitos reservados.
        </p>
      </div>
    </footer>
  )
}
