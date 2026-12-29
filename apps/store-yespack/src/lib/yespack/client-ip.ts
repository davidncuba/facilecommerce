import { headers } from "next/headers"

/**
 * IP de quem está na loja, para os limites por IP do backend. A chamada sai do
 * servidor da loja; sem repassar, todo pedido viria do mesmo IP. Vai no
 * `x-forwarded-for` da chamada ao backend.
 */
export async function clientIp(): Promise<string | null> {
  const incoming = await headers()
  const forwarded = incoming.get("x-forwarded-for")?.split(",")[0]?.trim()

  return forwarded || incoming.get("x-real-ip")?.trim() || null
}
