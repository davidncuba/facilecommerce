"use server"

import { sdk } from "@lib/config"
import { headers } from "next/headers"

import {
  fieldErrorsFromMessage,
  validateQuote,
  type QuoteInput,
  type QuoteResult,
} from "./quote-rules"

const GENERIC = "Não foi possível enviar agora. Tente de novo."
const CHECK_FIELDS = "Confira os campos destacados."
const CHECK_FORM = "Confira os dados do formulário e tente de novo."
const TOO_MANY =
  "Muitos envios em pouco tempo. Tente de novo em alguns minutos."

/**
 * IP de quem preencheu, para o limite de envios do backend. A chamada sai do
 * servidor da loja; sem repassar, todo pedido viria do mesmo IP.
 */
async function clientIp(): Promise<string | null> {
  const incoming = await headers()
  const forwarded = incoming.get("x-forwarded-for")?.split(",")[0]?.trim()

  return forwarded || incoming.get("x-real-ip")?.trim() || null
}

const errorStatus = (error: unknown): number | undefined =>
  typeof error === "object" && error !== null && "status" in error
    ? Number((error as { status: unknown }).status)
    : undefined

const errorMessage = (error: unknown): string =>
  error instanceof Error ? error.message : ""

/**
 * Envia o pedido de Personalizadas. Nunca lança: a mensagem volta no
 * resultado, porque o Next esconde a mensagem de um erro lançado em produção.
 */
export async function submitQuote(input: QuoteInput): Promise<QuoteResult> {
  const fieldErrors = validateQuote(input)

  if (Object.keys(fieldErrors).length > 0) {
    return { ok: false, message: CHECK_FIELDS, fieldErrors }
  }

  try {
    const ip = await clientIp()

    await sdk.client.fetch<{ ok: true }>("/store/custom-quotes", {
      method: "POST",
      body: input,
      headers: ip ? { "x-forwarded-for": ip } : {},
      cache: "no-store",
    })

    return { ok: true }
  } catch (error) {
    const status = errorStatus(error)

    if (status === 429) {
      return { ok: false, message: errorMessage(error) || TOO_MANY }
    }

    if (status === 400) {
      const fromServer = fieldErrorsFromMessage(errorMessage(error))

      console.warn("[personalizadas] pedido recusado:", errorMessage(error))

      return Object.keys(fromServer).length > 0
        ? { ok: false, message: CHECK_FIELDS, fieldErrors: fromServer }
        : { ok: false, message: CHECK_FORM }
    }

    console.error("[personalizadas] envio falhou:", error)
    return { ok: false, message: GENERIC }
  }
}
