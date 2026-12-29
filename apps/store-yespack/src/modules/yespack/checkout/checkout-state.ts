import type { HttpTypes } from "@medusajs/types"

import {
  addressErrors,
  fromMedusaAddress,
  type AddressFormValues,
} from "./address-form"
import {
  emailError,
  fromBuyer,
  phoneError,
  toBuyer,
  type BuyerFormValues,
} from "./buyer-form"

/** As seções do checkout que gravam no carrinho, na ordem da página. */
export const SECTION_ORDER = ["contact", "buyer", "address", "shipping"] as const

export type SectionKey = (typeof SECTION_ORDER)[number]

export type SavedSections = Record<SectionKey, boolean>

/** Uma opção de frete como a seção Frete mostra. */
export type ShippingChoice = {
  id: string
  name: string
  amount: number
  /** Prazo de entrega da opção, em dias úteis (`metadata.delivery_days`). */
  deliveryDays: number
}

/** O que o carrinho salvo já tem, para as seções reabrirem preenchidas. */
export type CheckoutInitial = {
  email: string
  phone: string
  buyer: BuyerFormValues
  shipping: AddressFormValues
  billing: AddressFormValues
  sameForBilling: boolean
  shippingOptionId: string | null
  saved: SavedSections
}

// O endereço que só tem o telefone (salvo pelo Contato) ainda não foi preenchido.
const isFilled = (address: HttpTypes.StoreCartAddress | null | undefined) =>
  Boolean(address?.address_1)

const sameAddress = (a: AddressFormValues, b: AddressFormValues) =>
  JSON.stringify(a) === JSON.stringify(b)

/** Opções de frete do Medusa no formato da seção Frete. */
export function shippingChoices(
  options: HttpTypes.StoreCartShippingOption[] | null | undefined
): ShippingChoice[] {
  return (options ?? []).map((option) => {
    const days = Number(
      (option as { metadata?: Record<string, unknown> | null }).metadata
        ?.delivery_days
    )

    return {
      id: option.id,
      name: option.name,
      amount: option.amount ?? 0,
      deliveryDays: Number.isFinite(days) && days > 0 ? days : 0,
    }
  })
}

/**
 * Estado inicial das seções a partir do carrinho salvo. Uma seção conta como
 * salva quando o carrinho já tem dados válidos dela; o frete, quando a opção
 * escolhida ainda é uma das oferecidas.
 */
export function checkoutInitial(
  cart: HttpTypes.StoreCart,
  choices: ShippingChoice[]
): CheckoutInitial {
  const email = cart.email ?? ""
  const phone = cart.shipping_address?.phone ?? ""
  const buyer = fromBuyer(cart.metadata?.buyer)
  const shipping = fromMedusaAddress(cart.shipping_address)
  const hasBilling = isFilled(cart.billing_address)
  const billing = hasBilling
    ? fromMedusaAddress(cart.billing_address)
    : fromMedusaAddress(null)
  const sameForBilling = !hasBilling || sameAddress(shipping, billing)
  const optionId =
    cart.shipping_methods?.[cart.shipping_methods.length - 1]
      ?.shipping_option_id ?? null
  const shippingOptionId = choices.some((choice) => choice.id === optionId)
    ? optionId
    : null

  const addressSaved =
    isFilled(cart.shipping_address) &&
    Object.keys(addressErrors(shipping)).length === 0 &&
    (sameForBilling || Object.keys(addressErrors(billing)).length === 0)

  return {
    email,
    phone,
    buyer,
    shipping,
    billing: sameForBilling ? fromMedusaAddress(null) : billing,
    sameForBilling,
    shippingOptionId,
    saved: {
      contact: !emailError(email) && !phoneError(phone),
      buyer: toBuyer(buyer).ok,
      address: addressSaved,
      shipping: shippingOptionId !== null,
    },
  }
}

/** A primeira seção ainda não salva, ou `null` com todas salvas. */
export function firstUnsaved(saved: SavedSections): SectionKey | null {
  return SECTION_ORDER.find((key) => !saved[key]) ?? null
}

/**
 * Prazo "produção + entrega", em dias úteis: o maior prazo de produção entre
 * as linhas (0 sem ficha) mais o prazo de entrega da opção.
 */
export function leadTime(productionDays: number, deliveryDays: number) {
  const total = productionDays + deliveryDays
  return {
    total,
    label: `${total} ${total === 1 ? "dia útil" : "dias úteis"}`,
  }
}
