import { NextRequest, NextResponse } from "next/server"

import { legacyRedirect } from "@lib/yespack/redirects"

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
