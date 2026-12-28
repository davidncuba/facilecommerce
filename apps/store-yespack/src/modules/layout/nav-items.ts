// Seções da loja. "Atacado" e "Personalizadas" ainda não têm página: a Fase 2
// cria as rotas, os links já ficam no lugar. `prefetch: false` evita que o
// Next pré-carregue essas rotas (hoje 404) e suje o console.
export type NavItem = { label: string; href: string; prefetch?: false }

export const STORE_SECTIONS: readonly NavItem[] = [
  { label: "Produtos", href: "/store" },
  { label: "Atacado", href: "/atacado", prefetch: false },
  { label: "Personalizadas", href: "/personalizadas", prefetch: false },
]
