import {
  isValidCnpj,
  isValidCpf,
  normalizeCnpj,
  onlyDigits,
} from "./br-documents"

const ICMS = ["contribuinte", "isento", "nao_contribuinte"] as const

/** Comprador guardado em `cart.metadata.buyer` e copiado para o pedido. */
export type Buyer = {
  type: "pf" | "pj"
  /**
   * Sem pontuação: CPF (11 dígitos) na PF; CNPJ (14 caracteres, letras
   * maiúsculas nas 12 primeiras posições) na PJ.
   */
  document: string
  name: string
  company_name?: string
  icms?: (typeof ICMS)[number]
  state_registration?: string
}

const STATE_REGISTRATION = /^[0-9./-]{1,20}$/

const isFilled = (value: unknown) =>
  typeof value === "string" && value.trim().length > 0

/** `null` quando o comprador é válido; senão, a mensagem para o cliente. */
export function buyerError(value: unknown): string | null {
  if (!value || typeof value !== "object") {
    return "Informe os dados do comprador."
  }
  const buyer = value as Record<string, unknown>
  const { type, document, icms, state_registration: registration } = buyer

  if (type !== "pf" && type !== "pj") {
    return "Informe se a compra é para pessoa física ou jurídica."
  }
  if (!isFilled(buyer.name)) {
    return "Informe o nome do comprador."
  }
  // O documento precisa chegar já normalizado: é o que fica no pedido.
  const [normalize, isValidDocument] =
    type === "pf" ? [onlyDigits, isValidCpf] : [normalizeCnpj, isValidCnpj]
  if (
    typeof document !== "string" ||
    document !== normalize(document) ||
    !isValidDocument(document)
  ) {
    return type === "pf"
      ? "CPF inválido. Confira o número."
      : "CNPJ inválido. Confira o número."
  }

  if (type === "pf") {
    return buyer.company_name === undefined &&
      icms === undefined &&
      registration === undefined
      ? null
      : "Razão social e dados de ICMS são só para pessoa jurídica."
  }

  if (!isFilled(buyer.company_name)) {
    return "Informe a razão social."
  }
  if (!ICMS.includes(icms as (typeof ICMS)[number])) {
    return "Informe a situação do ICMS."
  }
  if (icms !== "contribuinte") {
    return registration === undefined
      ? null
      : "A inscrição estadual é só para contribuinte do ICMS."
  }
  return typeof registration === "string" && STATE_REGISTRATION.test(registration)
    ? null
    : "Informe a inscrição estadual: até 20 números, pontos, traços ou barras."
}

/** Telefone com DDD: 10 ou 11 dígitos, com ou sem máscara. */
export function phoneError(value: unknown): string | null {
  const length = typeof value === "string" ? onlyDigits(value).length : 0
  return length === 10 || length === 11 ? null : "Informe um telefone com DDD."
}
