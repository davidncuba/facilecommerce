import {
  isValidCnpj,
  isValidCpf,
  normalizeCnpj,
  onlyDigits,
} from "./br-documents"

/** As três situações do ICMS da NF-e, na ordem do formulário. */
export const ICMS_OPTIONS = ["contribuinte", "isento", "nao_contribuinte"] as const

export type IcmsStatus = (typeof ICMS_OPTIONS)[number]

/**
 * Comprador guardado em `cart.metadata.buyer` (mesmo formato que o backend
 * confere na conclusão). `company_name` e `icms` só em PJ; `state_registration`
 * só em PJ contribuinte.
 */
export type Buyer = {
  type: "pf" | "pj"
  /** CPF com 11 dígitos ou CNPJ com 14 caracteres em maiúsculas, sem pontuação. */
  document: string
  /** Nome completo (PF) ou de quem recebe (PJ). */
  name: string
  company_name?: string
  icms?: IcmsStatus
  state_registration?: string
}

/** O que o cliente digitou: todos os campos, dos dois tipos. */
export type BuyerFormValues = {
  type: "pf" | "pj"
  name: string
  document: string
  company_name: string
  icms: IcmsStatus | ""
  state_registration: string
}

export type BuyerResult =
  | { ok: true; buyer: Buyer }
  | { ok: false; errors: Record<string, string> }

// Mesma regra do backend: só dígitos e `.-/`, de 1 a 20 caracteres.
const STATE_REGISTRATION = /^[0-9./-]{1,20}$/

const isIcms = (value: unknown): value is IcmsStatus =>
  ICMS_OPTIONS.includes(value as IcmsStatus)

/**
 * Comprador pronto para o carrinho, só com os campos do tipo escolhido: o que
 * o cliente preencheu no outro tipo antes de trocar fica de fora.
 */
export function toBuyer(form: BuyerFormValues): BuyerResult {
  const errors: Record<string, string> = {}
  const name = form.name.trim()

  if (form.type !== "pf" && form.type !== "pj") {
    return {
      ok: false,
      errors: { type: "Informe se a compra é para pessoa física ou jurídica." },
    }
  }

  if (!name) {
    errors.name =
      form.type === "pf"
        ? "Informe o nome completo."
        : "Informe o nome de quem recebe."
  }

  if (form.type === "pf") {
    const document = onlyDigits(form.document)

    if (!isValidCpf(document)) {
      errors.document = "CPF inválido. Confira o número."
    }

    return Object.keys(errors).length > 0
      ? { ok: false, errors }
      : { ok: true, buyer: { type: "pf", document, name } }
  }

  const document = normalizeCnpj(form.document)
  const companyName = form.company_name.trim()
  const registration = form.state_registration.trim()

  if (!isValidCnpj(document)) {
    errors.document = "CNPJ inválido. Confira o número."
  }
  if (!companyName) {
    errors.company_name = "Informe a razão social."
  }
  if (!isIcms(form.icms)) {
    errors.icms = "Informe a situação do ICMS."
  } else if (
    form.icms === "contribuinte" &&
    !STATE_REGISTRATION.test(registration)
  ) {
    errors.state_registration =
      "Informe a inscrição estadual: até 20 números, pontos, traços ou barras."
  }

  if (Object.keys(errors).length > 0 || !isIcms(form.icms)) {
    return { ok: false, errors }
  }

  return {
    ok: true,
    buyer: {
      type: "pj",
      document,
      name,
      company_name: companyName,
      icms: form.icms,
      ...(form.icms === "contribuinte"
        ? { state_registration: registration }
        : {}),
    },
  }
}

const text = (value: unknown) => (typeof value === "string" ? value : "")

/** Formulário reaberto a partir do `cart.metadata.buyer` salvo. */
export function fromBuyer(value: unknown): BuyerFormValues {
  const buyer = (value && typeof value === "object" ? value : {}) as Record<
    string,
    unknown
  >

  return {
    type: buyer.type === "pj" ? "pj" : "pf",
    name: text(buyer.name),
    document: text(buyer.document),
    company_name: text(buyer.company_name),
    icms: isIcms(buyer.icms) ? buyer.icms : "",
    state_registration: text(buyer.state_registration),
  }
}

// Contato: o e-mail é também o da nota; o telefone vai no endereço de entrega.

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function emailError(value: string): string | null {
  return EMAIL.test(value.trim()) ? null : "Informe um e-mail válido."
}

/** Telefone com DDD: 10 ou 11 dígitos, com ou sem máscara (regra do backend). */
export function phoneError(value: string): string | null {
  const length = onlyDigits(value).length
  return length === 10 || length === 11 ? null : "Informe um telefone com DDD."
}
