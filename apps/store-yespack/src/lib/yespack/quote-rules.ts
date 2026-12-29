/**
 * Regras do pedido de Personalizadas, as mesmas do `customQuoteInputSchema`
 * do backend (`apps/backend/src/modules/custom-quote/validation.ts`). O
 * backend continua sendo quem decide; aqui é só para avisar no campo antes
 * de enviar.
 */

export const QUOTE_PURPOSES = [
  { value: "docinhos", label: "Docinhos" },
  { value: "ovo_de_colher", label: "Ovo de colher" },
  { value: "presente", label: "Presente" },
  { value: "outro", label: "Outro" },
] as const

export type QuotePurpose = (typeof QUOTE_PURPOSES)[number]["value"]

export const QUOTE_QUANTITY_MAX = 1_000_000

/** Corpo de `POST /store/custom-quotes`. Campo opcional em branco vai como "". */
export type QuoteInput = {
  name: string
  phone: string
  email: string
  company?: string
  purpose?: QuotePurpose | ""
  approx_measure?: string
  quantity: number
  with_brand?: boolean
  desired_date?: string
  message?: string
  /** Honeypot: só um robô preenche. */
  website?: string
}

export type QuoteField = Exclude<keyof QuoteInput, "website">

export type QuoteFieldErrors = Partial<Record<QuoteField, string>>

export type QuoteResult =
  | { ok: true }
  | { ok: false; message: string; fieldErrors?: QuoteFieldErrors }

const maxLength = (max: number) => `Use no máximo ${max} caracteres.`

export const QUOTE_MESSAGES = {
  name: "Informe seu nome.",
  phone: "Informe um telefone com DDD (de 8 a 30 caracteres).",
  email: "Informe um e-mail válido.",
  purpose: "Escolha uma das opções.",
  quantity: "Informe a quantidade de caixas (pelo menos 1, número inteiro).",
  quantityMax: `A quantidade máxima é ${QUOTE_QUANTITY_MAX.toLocaleString(
    "pt-BR"
  )} caixas.`,
  desired_date: "Informe uma data válida.",
  with_brand: "Escolha Sim ou Não.",
} as const

export const QUOTE_FIELD_LABELS: Record<QuoteField, string> = {
  name: "Nome",
  phone: "Telefone / WhatsApp",
  email: "E-mail",
  company: "Empresa / confeitaria",
  purpose: "Para que é a caixa?",
  approx_measure: "Medida aproximada",
  quantity: "Quantidade",
  with_brand: "Com sua marca?",
  desired_date: "Prazo desejado",
  message: "Mensagem",
}

// O padrão de `z.email()` do zod 4, o mesmo que o backend usa.
const EMAIL =
  /^(?!\.)(?!.*\.\.)([A-Za-z0-9_'+\-.]*)[A-Za-z0-9_+-]@([A-Za-z0-9][A-Za-z0-9-]*\.)+[A-Za-z]{2,}$/

// `z.iso.date()`: AAAA-MM-DD com dia válido para o mês (e ano bissexto).
const isIsoDate = (value: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false
  }
  const date = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value)
}

const blank = (value: string | undefined) => !value || !value.trim()

/** Valida como o zod do backend. Objeto vazio quando está tudo certo. */
export function validateQuote(input: QuoteInput): QuoteFieldErrors {
  const errors: QuoteFieldErrors = {}
  const name = input.name.trim()
  const phone = input.phone.trim()

  if (name.length < 1) {
    errors.name = QUOTE_MESSAGES.name
  } else if (name.length > 120) {
    errors.name = maxLength(120)
  }

  if (phone.length < 8 || phone.length > 30) {
    errors.phone = QUOTE_MESSAGES.phone
  }

  if (!EMAIL.test(input.email) || input.email.length > 254) {
    errors.email = QUOTE_MESSAGES.email
  }

  const optionalMax: [QuoteField, string | undefined, number][] = [
    ["company", input.company, 120],
    ["approx_measure", input.approx_measure, 60],
    ["message", input.message, 2000],
  ]
  for (const [field, value, max] of optionalMax) {
    if (!blank(value) && value!.trim().length > max) {
      errors[field] = maxLength(max)
    }
  }

  if (
    !blank(input.purpose) &&
    !QUOTE_PURPOSES.some((purpose) => purpose.value === input.purpose)
  ) {
    errors.purpose = QUOTE_MESSAGES.purpose
  }

  if (!Number.isInteger(input.quantity) || input.quantity < 1) {
    errors.quantity = QUOTE_MESSAGES.quantity
  } else if (input.quantity > QUOTE_QUANTITY_MAX) {
    errors.quantity = QUOTE_MESSAGES.quantityMax
  }

  if (input.with_brand !== undefined && typeof input.with_brand !== "boolean") {
    errors.with_brand = QUOTE_MESSAGES.with_brand
  }

  if (!blank(input.desired_date) && !isIsoDate(input.desired_date!.trim())) {
    errors.desired_date = QUOTE_MESSAGES.desired_date
  }

  return errors
}

const FIELD_NAMES = Object.keys(QUOTE_FIELD_LABELS) as QuoteField[]

const FORMAT_ERRORS: [RegExp, QuoteField][] = [
  [/email/i, "email"],
  [/date/i, "desired_date"],
]

/**
 * Lê a mensagem de 400 do Medusa ("Invalid request: Field 'name' is
 * required; Invalid email address") e devolve os campos que dá para
 * reconhecer, com o texto em pt-BR.
 */
export function fieldErrorsFromMessage(message: string): QuoteFieldErrors {
  const errors: QuoteFieldErrors = {}

  for (const part of message.replace(/^Invalid request:\s*/, "").split(";")) {
    const quoted = part.match(/field '([a-z_]+)'/i)?.[1] as
      | QuoteField
      | undefined
    const field = quoted
      ? FIELD_NAMES.find((name) => name === quoted)
      : FORMAT_ERRORS.find(([pattern]) => pattern.test(part))?.[1]

    if (field && !errors[field]) {
      errors[field] = serverFieldMessage(field, part)
    }
  }

  return errors
}

const TEXT_MAX: Partial<Record<QuoteField, number>> = {
  name: 120,
  company: 120,
  approx_measure: 60,
  message: 2000,
}

function serverFieldMessage(field: QuoteField, issue: string): string {
  const tooBig = /too big/i.test(issue)
  const max = TEXT_MAX[field]

  if (tooBig && max) {
    return maxLength(max)
  }

  switch (field) {
    case "quantity":
      return tooBig ? QUOTE_MESSAGES.quantityMax : QUOTE_MESSAGES.quantity
    case "name":
    case "phone":
    case "email":
    case "purpose":
    case "desired_date":
    case "with_brand":
      return QUOTE_MESSAGES[field]
    case "company":
    case "approx_measure":
    case "message":
      return maxLength(max!)
  }
}
