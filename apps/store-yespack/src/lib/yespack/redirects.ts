// Endereços antigos do starter (quase todos com país na URL) para as rotas
// novas em português. Função pura: roda no middleware (Edge), sem API do Node.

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
 * Checkout, pedido confirmado e conta do starter, que saíram. A query deles
 * (`?step=`, por exemplo) não vale nas páginas novas e fica para trás.
 */
function removedTarget(segments: string[]): string | null {
  const [section = "", ...rest] = segments

  if (section === "checkout" && rest.length === 0) {
    return "/checkout"
  }

  if (section === "order" && rest.length === 2 && rest[1] === "confirmed") {
    return `/pedido/${rest[0]}/confirmado`
  }

  // A loja não tem conta.
  if (section === "account") {
    return "/"
  }

  return null
}

/**
 * Devolve o destino do redirect 308 de um endereço antigo do starter, ou
 * `null` quando o endereço não é do starter (rotas novas, `/api`, `/_next` e
 * arquivos). A query string vai junto, menos no checkout, no pedido e na conta.
 */
export function legacyRedirect(pathname: string): string | null {
  const queryStart = pathname.indexOf("?")
  const path = queryStart === -1 ? pathname : pathname.slice(0, queryStart)
  const query = queryStart === -1 ? "" : pathname.slice(queryStart)

  const parts = path.split("/").filter((segment) => segment !== "")
  const [first = "", ...rest] = parts

  if (!COUNTRY.test(first)) {
    // Sem país: o carrinho do starter, e o pedido e a conta, que o middleware
    // antigo levava para `/br`. `/checkout` já é a página nova.
    if (first === "cart" && rest.length === 0) {
      return `/carrinho${query}`
    }

    return first === "checkout" ? null : removedTarget(parts)
  }

  const removed = removedTarget(rest)

  if (removed !== null) {
    return removed
  }

  const to = target(rest)

  return to === null ? null : `${to}${query}`
}
