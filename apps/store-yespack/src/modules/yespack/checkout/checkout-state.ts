import type { FreightOption } from "@lib/data/freight"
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

/**
 * Estado inicial das seções a partir do carrinho salvo. Uma seção conta como
 * salva quando o carrinho já tem dados válidos dela; o frete, quando a opção
 * escolhida ainda é cotada pelo mesmo valor que o carrinho cobra.
 */
export function checkoutInitial(
  cart: HttpTypes.StoreCart,
  options: FreightOption[]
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
  const method = cart.shipping_methods?.[cart.shipping_methods.length - 1]
  const option = options.find(
    (item) => item.shippingOptionId === method?.shipping_option_id
  )
  const shippingOptionId = option?.shippingOptionId ?? null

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
      shipping: option !== undefined && option.amount === method?.amount,
    },
  }
}

/** A primeira seção ainda não salva, ou `null` com todas salvas. */
export function firstUnsaved(saved: SavedSections): SectionKey | null {
  return SECTION_ORDER.find((key) => !saved[key]) ?? null
}
