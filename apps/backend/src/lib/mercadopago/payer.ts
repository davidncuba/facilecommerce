import { isValidCnpj, isValidCpf, normalizeCnpj, onlyDigits } from "../checkout/br-documents"
import type { MpPayerExtras } from "./types"

/**
 * Dados do comprador que o antifraude do Mercado Pago usa. Vêm do carrinho
 * (o comprador em `metadata.buyer` e o telefone do endereço de entrega). O
 * que falta ou não tem formato válido fica de fora: nunca impede o pagamento.
 */
export function mpPayerFrom(buyer: unknown, phone: unknown): MpPayerExtras {
  const payer: MpPayerExtras = {}
  const data = buyer && typeof buyer === "object" ? (buyer as Record<string, unknown>) : {}

  // Na PJ o documento é o CNPJ: o nome que combina com ele é a razão social.
  const name = data.type === "pj" ? data.company_name : data.name
  const words = typeof name === "string" ? name.trim().split(/\s+/).filter(Boolean) : []
  if (data.type === "pj" && words.length) {
    payer.first_name = words.join(" ")
  } else if (words.length) {
    payer.first_name = words[0]
    if (words.length > 1) {
      payer.last_name = words.slice(1).join(" ")
    }
  }

  const document = typeof data.document === "string" ? data.document : ""
  if (data.type === "pf" && document === onlyDigits(document) && isValidCpf(document)) {
    payer.identification = { type: "CPF", number: document }
  } else if (data.type === "pj" && document === normalizeCnpj(document) && isValidCnpj(document)) {
    payer.identification = { type: "CNPJ", number: document }
  }

  let digits = typeof phone === "string" ? onlyDigits(phone) : ""
  if ((digits.length === 12 || digits.length === 13) && digits.startsWith("55")) {
    digits = digits.slice(2)
  }
  if (digits.length === 10 || digits.length === 11) {
    payer.phone = { area_code: digits.slice(0, 2), number: digits.slice(2) }
  }
  return payer
}

const DESCRIPTION_MAX = 256

/** "2x Caixa A, 1x Caixa B", até 256 caracteres (o limite do MP). */
export function itemsDescription(
  items: { title?: unknown; quantity?: unknown }[]
): string | undefined {
  const parts = items
    .filter(
      (item) =>
        typeof item.title === "string" &&
        item.title.trim() &&
        typeof item.quantity === "number" &&
        item.quantity > 0
    )
    .map((item) => `${item.quantity}x ${(item.title as string).trim()}`)
  if (!parts.length) {
    return undefined
  }
  // Por caractere, não por unidade UTF-16: um emoji nunca fica pela metade.
  const chars = Array.from(parts.join(", "))
  return chars.length <= DESCRIPTION_MAX
    ? chars.join("")
    : `${chars.slice(0, DESCRIPTION_MAX - 1).join("")}…`
}

const str = (value: unknown, pattern: RegExp) =>
  typeof value === "string" && pattern.test(value) ? value : undefined

/**
 * Lê do `data` da sessão o que o middleware pôs. O `data` é gravado e volta no
 * `updatePayment`: confere o formato de novo em vez de confiar nele.
 */
export function readCheckoutExtras(data: unknown): {
  payer: MpPayerExtras
  itemDescription?: string
  registrationDate?: string
} {
  const source = data && typeof data === "object" ? (data as Record<string, unknown>) : {}
  const raw =
    source.payer && typeof source.payer === "object"
      ? (source.payer as Record<string, unknown>)
      : {}
  const payer: MpPayerExtras = {}

  const firstName = str(raw.first_name, /^.{1,150}$/)
  if (firstName) payer.first_name = firstName
  const lastName = str(raw.last_name, /^.{1,100}$/)
  if (lastName) payer.last_name = lastName

  const id = raw.identification as Record<string, unknown> | undefined
  const number = typeof id?.number === "string" ? id.number : ""
  if (
    (id?.type === "CPF" && number === onlyDigits(number) && isValidCpf(number)) ||
    (id?.type === "CNPJ" && number === normalizeCnpj(number) && isValidCnpj(number))
  ) {
    payer.identification = { type: id.type, number }
  }
  const phone = raw.phone as Record<string, unknown> | undefined
  if (phone && str(phone.area_code, /^\d{2}$/) && str(phone.number, /^\d{8,9}$/)) {
    payer.phone = { area_code: phone.area_code as string, number: phone.number as string }
  }

  const result: ReturnType<typeof readCheckoutExtras> = { payer }
  const description =
    typeof source.item_description === "string" &&
    source.item_description &&
    Array.from(source.item_description).length <= DESCRIPTION_MAX
      ? source.item_description
      : undefined
  if (description) result.itemDescription = description
  const registered = str(source.registration_date, /^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/)
  if (registered) result.registrationDate = registered
  return result
}
