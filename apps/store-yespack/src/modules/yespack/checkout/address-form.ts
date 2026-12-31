import type { HttpTypes } from "@medusajs/types"

import { onlyDigits } from "./br-documents"
import type { Buyer } from "./buyer-form"

/** As 27 UFs, em ordem alfabética da sigla. */
export const UFS: readonly string[] = [
  "AC", "AL", "AM", "AP", "BA", "CE", "DF", "ES", "GO",
  "MA", "MG", "MS", "MT", "PA", "PB", "PE", "PI", "PR",
  "RJ", "RN", "RO", "RR", "RS", "SC", "SE", "SP", "TO",
]

/** Endereço brasileiro como o cliente preenche. */
export type AddressFormValues = {
  postal_code: string
  street: string
  number: string
  complement: string
  neighborhood: string
  city: string
  province: string
  /** Código IBGE da cidade, quando veio da consulta de CEP; `""` sem ele. */
  ibge_code: string
}

/** Quem recebe: o nome do comprador e, em PJ, a razão social. */
export type Receiver = { name: string; company?: string }

/** Resposta da consulta de CEP (`GET /store/cep/:cep`). */
export type CepLookupResult =
  | {
      status: "found"
      cep: {
        postal_code: string
        street: string
        neighborhood: string
        city: string
        state: string
        ibge_code: string
      }
    }
  | { status: "not_found" }
  | { status: "unavailable" }

export const CEP_LENGTH_MESSAGE = "Informe o CEP com 8 dígitos."

export const CEP_NOT_FOUND =
  "CEP não encontrado. Confira o número ou preencha o endereço."

export function receiverOf(buyer: Buyer): Receiver {
  return buyer.type === "pj" && buyer.company_name
    ? { name: buyer.name, company: buyer.company_name }
    : { name: buyer.name }
}

/** Erros por campo; vazio quando o endereço está completo. */
export function addressErrors(form: AddressFormValues): Record<string, string> {
  const errors: Record<string, string> = {}
  const required: [keyof AddressFormValues, string][] = [
    ["street", "Informe a rua."],
    ["number", "Informe o número."],
    ["neighborhood", "Informe o bairro."],
    ["city", "Informe a cidade."],
  ]

  if (onlyDigits(form.postal_code).length !== 8) {
    errors.postal_code = CEP_LENGTH_MESSAGE
  }
  for (const [field, message] of required) {
    if (!form[field].trim()) {
      errors[field] = message
    }
  }
  if (!UFS.includes(form.province.trim().toUpperCase())) {
    errors.province = "Escolha a UF."
  }

  return errors
}

/** `name` dividido no primeiro espaço: o resto vai inteiro em `last_name`. */
function splitName(name: string) {
  const trimmed = name.trim()
  const space = trimmed.indexOf(" ")

  return space === -1
    ? { first_name: trimmed, last_name: "" }
    : {
        first_name: trimmed.slice(0, space),
        last_name: trimmed.slice(space + 1).trim(),
      }
}

/**
 * Endereço no formato do Medusa: número, bairro e código IBGE em `metadata`
 * (a etiqueta e a nota leem separados), CEP e telefone só com dígitos (o
 * telefone com DDD, sem +55) e `company` só em PJ.
 */
export function toMedusaAddress(
  form: AddressFormValues,
  receiver: Receiver,
  phone: string
): HttpTypes.StoreAddAddress {
  const ibgeCode = form.ibge_code.trim()

  return {
    ...splitName(receiver.name),
    ...(receiver.company ? { company: receiver.company.trim() } : {}),
    phone: onlyDigits(phone),
    address_1: form.street.trim(),
    address_2: form.complement.trim(),
    city: form.city.trim(),
    province: form.province.trim().toUpperCase(),
    postal_code: onlyDigits(form.postal_code),
    country_code: "br",
    metadata: {
      number: form.number.trim(),
      neighborhood: form.neighborhood.trim(),
      ...(ibgeCode ? { ibge_code: ibgeCode } : {}),
    },
  }
}

type MedusaAddressLike = {
  postal_code?: string | null
  address_1?: string | null
  address_2?: string | null
  city?: string | null
  province?: string | null
  metadata?: Record<string, unknown> | null
}

const text = (value: unknown) => (typeof value === "string" ? value : "")

/** Formulário a partir do endereço salvo no carrinho (o inverso de `toMedusaAddress`). */
export function fromMedusaAddress(
  address: MedusaAddressLike | null | undefined
): AddressFormValues {
  const metadata = address?.metadata ?? {}

  return {
    postal_code: address?.postal_code ?? "",
    street: address?.address_1 ?? "",
    number: text(metadata.number),
    complement: address?.address_2 ?? "",
    neighborhood: text(metadata.neighborhood),
    city: address?.city ?? "",
    // O Medusa pode guardar a UF em minúsculas.
    province: (address?.province ?? "").toUpperCase(),
    ibge_code: text(metadata.ibge_code),
  }
}
