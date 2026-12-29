// Endereços antigos do starter (com país na URL) para as rotas novas em
// português. Função pura: roda no middleware (Edge), sem API do Node.

const STATIC: Record<string, string> = {
  "": "/",
  store: "/produtos",
  search: "/produtos",
  cart: "/carrinho",
  privacy: "/politicas/privacidade",
  terms: "/politicas/condicoes",
  returns: "/politicas/trocas",
  shipping: "/politicas/entregas",
  contact: "/sobre",
}

const COUNTRY = /^[a-z]{2}$/i

function target(segments: string[]): string | null {
  const [section = "", ...rest] = segments

  if (rest.length === 0 && section in STATIC) {
    return STATIC[section]
  }

  if (section === "products" && rest.length === 1) {
    return `/produto/${rest[0]}`
  }

  if (section === "categories" && rest.length > 0) {
    return `/categoria/${rest[rest.length - 1]}`
  }

  if (section === "collections" && rest.length === 1) {
    return "/produtos"
  }

  return null
}

/**
 * Devolve o destino do redirect 308 de um endereço antigo, com a query string
 * preservada, ou `null` quando o endereço não é do starter (checkout, pedido,
 * conta, rotas novas, `/api`, `/_next` e arquivos).
 */
export function legacyRedirect(pathname: string): string | null {
  const queryStart = pathname.indexOf("?")
  const path = queryStart === -1 ? pathname : pathname.slice(0, queryStart)
  const query = queryStart === -1 ? "" : pathname.slice(queryStart)

  const [country, ...segments] = path
    .split("/")
    .filter((segment) => segment !== "")

  // O carrinho do starter sem país (o checkout e o retorno do pagamento ainda
  // mandam para `/cart`).
  if (country === "cart" && segments.length === 0) {
    return `/carrinho${query}`
  }

  if (!country || !COUNTRY.test(country)) {
    return null
  }

  const to = target(segments)

  return to === null ? null : `${to}${query}`
}
