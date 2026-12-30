import "server-only"
import { cookies as nextCookies } from "next/headers"

export const getAuthHeaders = async (): Promise<
  { authorization: string } | Record<string, never>
> => {
  try {
    const cookies = await nextCookies()
    const token = cookies.get("_medusa_jwt")?.value

    if (!token) {
      return {}
    }

    return { authorization: `Bearer ${token}` }
  } catch {
    return {}
  }
}

export const getCacheTag = async (tag: string): Promise<string> => {
  try {
    const cookies = await nextCookies()
    const cacheId = cookies.get("_medusa_cache_id")?.value

    if (!cacheId) {
      return ""
    }

    return `${tag}-${cacheId}`
  } catch {
    return ""
  }
}

export const getCacheOptions = async (
  tag: string
): Promise<{ tags: string[] } | Record<string, never>> => {
  if (typeof window !== "undefined") {
    return {}
  }

  const cacheTag = await getCacheTag(tag)

  if (!cacheTag) {
    return {}
  }

  return { tags: [`${cacheTag}`] }
}

export const getCartId = async () => {
  const cookies = await nextCookies()
  return cookies.get("_medusa_cart_id")?.value
}

// `sameSite: "lax"`, não `"strict"`: quem volta de um pagamento por redirect
// chega por uma navegação vinda de outro site, e um cookie "strict" não iria
// junto (a loja veria um visitante sem carrinho).
export const setCartId = async (cartId: string) => {
  const cookies = await nextCookies()
  cookies.set("_medusa_cart_id", cartId, {
    maxAge: 60 * 60 * 24 * 7,
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
  })
}

export const removeCartId = async () => {
  const cookies = await nextCookies()
  cookies.set("_medusa_cart_id", "", {
    maxAge: -1,
  })
}

// O último pedido concluído neste navegador, por pouco tempo: um segundo envio
// de "Pagar com Mercado Pago" (o carrinho já virou pedido e o cookie dele saiu) vai
// para a página desse pedido, não para um erro.
const LAST_ORDER_COOKIE = "_yespack_last_order"

export const setLastOrderId = async (orderId: string) => {
  const cookies = await nextCookies()
  cookies.set(LAST_ORDER_COOKIE, orderId, {
    maxAge: 60 * 10,
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
  })
}

export const getLastOrderId = async () => {
  const cookies = await nextCookies()
  return cookies.get(LAST_ORDER_COOKIE)?.value || undefined
}
