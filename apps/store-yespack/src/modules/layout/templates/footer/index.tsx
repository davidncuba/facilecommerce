import LocalizedClientLink from "@modules/common/components/localized-client-link"
import Logo from "@modules/layout/components/logo"
import { type NavItem, STORE_SECTIONS } from "@modules/layout/nav-items"

const SLOGAN = "Embalagens que valorizam o seu produto."

// Rotas institucionais ainda não existem: a Fase 2 cria as páginas.
const INSTITUTIONAL: NavItem[] = [
  { label: "Sobre", href: "/sobre", prefetch: false },
  { label: "Políticas", href: "/politicas", prefetch: false },
]

// Sem dado real de contato ainda: nada inventado, só o marcador.
const SUPPORT = [
  { label: "E-mail", value: "[FICTÍCIO]" },
  { label: "WhatsApp", value: "[FICTÍCIO]" },
  { label: "Horário", value: "[FICTÍCIO]" },
]

const linkClass =
  "text-sm text-muted-foreground transition-colors hover:text-foreground"

function FooterColumn({
  title,
  children,
}: {
  title: string
  children: React.ReactNode
}) {
  return (
    <div className="flex flex-col gap-3">
      <h2 className="font-heading text-sm font-bold text-foreground">
        {title}
      </h2>
      <ul className="flex flex-col gap-2">{children}</ul>
    </div>
  )
}

export default function Footer() {
  return (
    <footer className="w-full border-t border-border bg-muted">
      <div className="content-container flex flex-col gap-10 py-12">
        <div className="flex flex-col gap-10 lg:flex-row lg:justify-between">
          <div className="flex max-w-xs flex-col gap-3">
            <Logo variant="mono-dark" className="h-8 w-auto" />
            <p className="text-sm text-muted-foreground">{SLOGAN}</p>
          </div>

          <div className="grid grid-cols-2 gap-8 sm:grid-cols-3 lg:gap-16">
            <FooterColumn title="Loja">
              {STORE_SECTIONS.map((item) => (
                <li key={item.href}>
                  <LocalizedClientLink
                    href={item.href}
                    prefetch={item.prefetch}
                    className={linkClass}
                  >
                    {item.label}
                  </LocalizedClientLink>
                </li>
              ))}
            </FooterColumn>

            <FooterColumn title="Institucional">
              {INSTITUTIONAL.map((item) => (
                <li key={item.href}>
                  <LocalizedClientLink
                    href={item.href}
                    prefetch={item.prefetch}
                    className={linkClass}
                  >
                    {item.label}
                  </LocalizedClientLink>
                </li>
              ))}
            </FooterColumn>

            <FooterColumn title="Atendimento">
              {SUPPORT.map((item) => (
                <li key={item.label} className="text-sm text-muted-foreground">
                  <span className="font-medium text-foreground">
                    {item.label}:
                  </span>{" "}
                  {item.value}
                </li>
              ))}
            </FooterColumn>
          </div>
        </div>

        <p className="border-t border-border pt-6 text-xs text-muted-foreground">
          © {new Date().getFullYear()} Yespack. Todos os direitos reservados.
        </p>
      </div>
    </footer>
  )
}
