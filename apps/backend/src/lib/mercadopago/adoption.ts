import { createHmac, timingSafeEqual } from "crypto"

/**
 * Prova de que o pedido de adotar uma Order veio do servidor: a Store API
 * repassa o `data` da sessão enviado pelo comprador, e o segredo ele não tem.
 */
export function adoptionToken(
  secret: string,
  mpOrderId: string,
  cartId: string
): string {
  return createHmac("sha256", secret)
    .update(`${mpOrderId}:${cartId}`)
    .digest("hex")
}

export function verifyAdoptionToken(
  secret: string,
  mpOrderId: string,
  cartId: string,
  token: unknown
): boolean {
  if (!secret || typeof token !== "string") {
    return false
  }
  const expected = Buffer.from(adoptionToken(secret, mpOrderId, cartId))
  const received = Buffer.from(token)
  // timingSafeEqual lança com tamanhos diferentes.
  return (
    received.length === expected.length && timingSafeEqual(received, expected)
  )
}
