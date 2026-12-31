"use server"

import { sdk } from "@lib/config"
import { backendHeaders } from "@lib/yespack/backend-headers"
import { cartErrorMessage } from "@lib/yespack/cart-messages"
import { clientIp } from "@lib/yespack/client-ip"
import { lookupCepAction } from "@modules/yespack/checkout/actions"
import {
  CEP_LENGTH_MESSAGE,
  CEP_NOT_FOUND,
  fromMedusaAddress,
} from "@modules/yespack/checkout/address-form"
import { onlyDigits } from "@modules/yespack/checkout/br-documents"
import type { HttpTypes } from "@medusajs/types"

import { retrieveCart, updateCart } from "./cart"
import { getAuthHeaders } from "./cookies"

export type FreightOption = {
  shippingOptionId: string
  name: string
  carrier: string
  amount: number
  realAmount: number
  free: boolean
  /** Produção + transportadora, em dias úteis. */
  totalDays: number
}

export type FreightView = {
  status:
    | "ok"
    | "unavailable"
    /** O limite de consultas do backend (429), não o Melhor Envio. */
    | "rate_limited"
    | "no_service"
    | "missing_data"
    | "no_address"
  options: FreightOption[]
}

type RawFreight = {
  status: FreightView["status"]
  options: {
    shipping_option_id: string
    name: string
    carrier: string
    amount?: number | null
    real_amount: number
    free: boolean
    total_days: number
  }[]
}

const LOOKUP_FAILED = "Não foi possível consultar o CEP agora. Tente de novo."
const NO_CART = "Não encontramos o seu carrinho. Volte ao carrinho e tente de novo."
const SAVE_FAILED = "Não foi possível salvar agora. Tente de novo."

const UNAVAILABLE: FreightView = { status: "unavailable", options: [] }

/**
 * As opções de entrega do carrinho com preço e prazo, sempre lidas na hora. O
 * backend limita por IP, então o do comprador vai junto. Nunca lança.
 */
export async function retrieveFreight(cartId: string): Promise<FreightView> {
  try {
    const { status, options } = await sdk.client.fetch<RawFreight>(
      `/store/carts/${encodeURIComponent(cartId)}/freight`,
      {
        method: "GET",
        headers: {
          ...(await getAuthHeaders()),
          ...backendHeaders(await clientIp()),
        },
        cache: "no-store",
      }
    )
    // Sem preço, a opção não existe para a loja (nunca vale como grátis).
    const priced = options.flatMap((option) =>
      typeof option.amount === "number" && Number.isFinite(option.amount)
        ? [
            {
              shippingOptionId: option.shipping_option_id,
              name: option.name,
              carrier: option.carrier,
              amount: option.amount,
              realAmount: option.real_amount,
              free: option.free,
              totalDays: option.total_days,
            },
          ]
        : []
    )

    // Do mais barato para o mais caro; no empate, o que chega antes.
    priced.sort((a, b) => a.amount - b.amount || a.totalDays - b.totalDays)

    return status === "ok" && priced.length === 0
      ? UNAVAILABLE
      : { status, options: priced }
  } catch (error) {
    console.error("[frete] cotação indisponível:", error)
    return (error as { status?: number }).status === 429
      ? { status: "rate_limited", options: [] }
      : UNAVAILABLE
  }
}

type Address = HttpTypes.StoreCartAddress

const sameAddress = (a: Address, b: Address) =>
  JSON.stringify(fromMedusaAddress(a)) === JSON.stringify(fromMedusaAddress(b))

/**
 * Grava no carrinho o endereço de entrega mínimo para cotar: CEP, UF e país.
 * Com outro CEP, o endereço antigo não vale mais; o contato continua.
 */
export async function setCartPostalCodeAction(
  cep: string
): Promise<{ ok: true } | { ok: false; message: string }> {
  const digits = onlyDigits(cep)

  if (digits.length !== 8) {
    return { ok: false, message: CEP_LENGTH_MESSAGE }
  }

  const found = await lookupCepAction(digits)

  if (found.status !== "found") {
    return {
      ok: false,
      message: found.status === "not_found" ? CEP_NOT_FOUND : LOOKUP_FAILED,
    }
  }

  const province = found.cep.state.toUpperCase()

  try {
    const cart = await retrieveCart(
      undefined,
      "id,*shipping_address,*billing_address",
      "no-store"
    )

    if (!cart) {
      return { ok: false, message: NO_CART }
    }

    const current = cart.shipping_address

    if (
      current?.postal_code &&
      onlyDigits(current.postal_code) === digits &&
      current.province?.toUpperCase() === province
    ) {
      return { ok: true }
    }

    const shipping: HttpTypes.StoreAddAddress = {
      postal_code: digits,
      province,
      country_code: "br",
      ...(current?.phone ? { phone: current.phone } : {}),
      ...(current?.first_name ? { first_name: current.first_name } : {}),
      ...(current?.last_name ? { last_name: current.last_name } : {}),
      ...(current?.company ? { company: current.company } : {}),
      // Rua, número e bairro eram do CEP anterior.
      ...(current?.address_1
        ? {
            address_1: "",
            address_2: "",
            city: "",
            metadata: { number: "", neighborhood: "", ibge_code: "" },
          }
        : {}),
    }
    const billing = cart.billing_address

    await updateCart({
      shipping_address: shipping,
      // A nota que era igual à entrega acompanha.
      ...(current?.address_1 && billing && sameAddress(current, billing)
        ? { billing_address: shipping }
        : {}),
    })

    return { ok: true }
  } catch (error) {
    console.error("[frete] CEP não gravado:", error)
    return { ok: false, message: cartErrorMessage(error, SAVE_FAILED) }
  }
}
