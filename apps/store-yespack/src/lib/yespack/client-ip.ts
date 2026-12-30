import { headers } from "next/headers"

/**
 * IP de quem está na loja, para os limites por IP do backend. A chamada sai do
 * servidor da loja; sem repassar, todo pedido viria do mesmo IP. Atrás da
 * Cloudflare, o `cf-connecting-ip` é o do cliente. Vai ao backend pelo
 * `backendHeaders`.
 */
export async function clientIp(): Promise<string | null> {
  const incoming = await headers()

  return (
    incoming.get("cf-connecting-ip")?.trim() ||
    incoming.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    incoming.get("x-real-ip")?.trim() ||
    null
  )
}
