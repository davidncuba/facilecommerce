import { NextRequest, NextResponse } from "next/server"

import { legacyRedirect } from "@lib/yespack/redirects"

/** Compara sem parar no primeiro byte diferente (o edge não tem node:crypto). */
function sameSecret(received: string, expected: string) {
  if (received.length !== expected.length) {
    return false
  }

  let difference = 0
  for (let i = 0; i < expected.length; i++) {
    difference |= received.charCodeAt(i) ^ expected.charCodeAt(i)
  }

  return difference === 0
}

export async function middleware(request: NextRequest) {
  // Só a Cloudflare põe o cabeçalho: sem ele, o acesso pulou o Access. Sem a
  // variável (dev e testes), não há o que conferir.
  const originSecret = process.env.ORIGIN_AUTH_SECRET?.trim()

  if (
    originSecret &&
    !sameSecret(
      request.headers.get("x-facile-origin-auth") ?? "",
      originSecret
    )
  ) {
    return new NextResponse("Forbidden", { status: 403 })
  }

  const { pathname, search } = request.nextUrl

  // Um nome de arquivo, como /robots.txt. Um "." num segmento anterior é página.
  if (/\.[a-z0-9]+$/i.test(pathname)) {
    return NextResponse.next()
  }

  const legacy = legacyRedirect(`${pathname}${search}`)

  if (legacy) {
    return NextResponse.redirect(new URL(legacy, request.url), 308)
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
    "/((?!api/|\\.well-known/|_next/static|_next/image|favicon.ico|images/|assets/|.*\\.(?:png|svg|jpg|jpeg|gif|webp)$).*)",
  ],
}
