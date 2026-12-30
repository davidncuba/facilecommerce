import { createHmac, timingSafeEqual } from "crypto"

/** Confere o `x-signature` (`ts=<ts>,v1=<hex>`) de uma notificação do MP. */
export function verifyWebhookSignature(input: {
  secret: string
  signatureHeader?: string
  requestId?: string
  dataId?: string
}): boolean {
  const { secret, signatureHeader, requestId, dataId } = input
  if (!secret || !signatureHeader || !requestId || !dataId) {
    return false
  }

  const parts = new Map(
    signatureHeader.split(",").map((part) => {
      const [key, value = ""] = part.split("=")
      return [key.trim(), value.trim()]
    })
  )
  const ts = parts.get("ts")
  const v1 = parts.get("v1")
  if (!ts || !v1) {
    return false
  }

  const expected = Buffer.from(
    createHmac("sha256", secret)
      .update(`id:${dataId.toLowerCase()};request-id:${requestId};ts:${ts};`)
      .digest("hex")
  )
  const received = Buffer.from(v1)
  // timingSafeEqual lança com tamanhos diferentes.
  return (
    received.length === expected.length && timingSafeEqual(received, expected)
  )
}
