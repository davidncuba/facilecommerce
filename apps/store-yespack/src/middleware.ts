import { NextRequest, NextResponse } from "next/server"

import { legacyRedirect } from "@lib/yespack/redirects"
import { STORE_COUNTRY } from "@lib/yespack/region-constants"

// Rotas do starter que continuam com país na URL até a Fase 3 (checkout,
// pedido, conta e as rotas de carrinho usadas pelo checkout e por agentes).
const COUNTRY_SECTIONS = new Set(["checkout", "order", "account", "cart"])

const COUNTRY = /^[a-z]{2}$/i

/**
 * Caminho com o país da loja para as rotas que ainda precisam dele, ou `null`
 * se o caminho já está certo ou não é uma dessas rotas.
 */
function withStoreCountry(pathname: string): string | null {
  const [first = "", second = ""] = pathname.split("/").filter(Boolean)

  if (COUNTRY_SECTIONS.has(first)) {
    return `/${STORE_COUNTRY}${pathname}`
  }

  if (
    COUNTRY.test(first) &&
    first !== STORE_COUNTRY &&
    COUNTRY_SECTIONS.has(second)
  ) {
    return `/${STORE_COUNTRY}${pathname.slice(first.length + 1)}`
  }

  return null
}

export async function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl

  // Um nome de arquivo, como /robots.txt. Um "." num segmento anterior é página.
  if (/\.[a-z0-9]+$/i.test(pathname)) {
    return NextResponse.next()
  }

  const legacy = legacyRedirect(`${pathname}${search}`)

  if (legacy) {
    return NextResponse.redirect(new URL(legacy, request.url), 308)
  }

  const countryPath = withStoreCountry(pathname)

  if (countryPath) {
    return NextResponse.redirect(
      new URL(`${countryPath}${search}`, request.url),
      307
    )
  }

  const response = NextResponse.next()

  // Identifica o visitante nas tags de cache dos dados do Medusa.
  if (!request.cookies.get("_medusa_cache_id")) {
    response.cookies.set("_medusa_cache_id", crypto.randomUUID(), {
      maxAge: 60 * 60 * 24,
    })
  }

  return response
}

export const config = {
  matcher: [
    "/((?!api/|ucp/|buy/|\\.well-known/|_next/static|_next/image|favicon.ico|images/|assets/|.*\\.(?:png|svg|jpg|jpeg|gif|webp)$).*)",
  ],
}
