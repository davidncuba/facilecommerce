/*
 * Réplica estática do cabeçalho e do rodapé de apps/store-yespack
 * (modules/layout/templates), que dependem do Next e não renderizam aqui.
 */
import { Badge } from "@facilecommerce/ui/components/badge"
import { Button } from "@facilecommerce/ui/components/button"
import { Menu, Search, ShoppingCart, UserRound } from "lucide-react"
import { logo, SLOGAN } from "./shared"

const SECTIONS = ["Produtos", "Atacado", "Personalizadas"]

export function Header() {
  return (
    <div className="rounded-lg border border-border bg-background">
      <div className="flex h-16 items-center gap-2 px-4 lg:gap-8">
        <Button variant="ghost" size="icon" aria-label="Menu" className="lg:hidden">
          <Menu className="size-5" aria-hidden />
        </Button>
        <img src={logo("horizontal")} alt="Yespack" className="h-7 w-auto sm:h-8" />
        <ul className="hidden items-center gap-6 lg:flex">
          {SECTIONS.map((label) => (
            <li key={label} className="font-heading text-sm font-semibold">{label}</li>
          ))}
        </ul>
        <div className="ml-auto flex items-center gap-1">
          <Button variant="ghost" size="icon" aria-label="Buscar">
            <Search className="size-5" aria-hidden />
          </Button>
          <Button variant="ghost" size="icon" aria-label="Minha conta" className="hidden lg:inline-flex">
            <UserRound className="size-5" aria-hidden />
          </Button>
          <Button variant="ghost" size="icon" aria-label="Carrinho" className="relative">
            <ShoppingCart className="size-5" aria-hidden />
            <Badge className="absolute -top-0.5 -right-0.5 px-1.5">2</Badge>
          </Button>
        </div>
      </div>
    </div>
  )
}

const COLUMNS = [
  ["Loja", SECTIONS],
  ["Institucional", ["Sobre", "Políticas"]],
  ["Atendimento", ["E-mail: [FICTÍCIO]", "WhatsApp: [FICTÍCIO]", "Horário: [FICTÍCIO]"]],
] as const

export function Footer() {
  return (
    <div className="rounded-lg border border-border bg-muted p-6">
      <div className="flex flex-col gap-8 lg:flex-row lg:justify-between">
        <div className="flex max-w-xs flex-col gap-3">
          <img src={logo("mono-escuro")} alt="Yespack" className="h-8 w-auto self-start" />
          <p className="text-sm text-muted-foreground">{SLOGAN}</p>
        </div>
        <div className="grid grid-cols-2 gap-8 sm:grid-cols-3">
          {COLUMNS.map(([title, items]) => (
            <div key={title} className="flex flex-col gap-3">
              <h4 className="text-sm font-bold">{title}</h4>
              <ul className="flex flex-col gap-2 text-sm text-muted-foreground">
                {items.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
      <p className="mt-8 border-t border-border pt-6 text-xs text-muted-foreground">
        © Yespack. Todos os direitos reservados.
      </p>
    </div>
  )
}
