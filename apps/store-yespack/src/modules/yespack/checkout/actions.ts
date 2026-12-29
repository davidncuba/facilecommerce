"use server"

import { sdk } from "@lib/config"
import {
  initiatePaymentSession,
  placeOrder,
  retrieveCart,
  setShippingMethod,
  updateCart,
} from "@lib/data/cart"
import { getCartId, getLastOrderId } from "@lib/data/cookies"
import { cartErrorMessage } from "@lib/yespack/cart-messages"
import { clientIp } from "@lib/yespack/client-ip"
import type { HttpTypes } from "@medusajs/types"
import { redirect, unstable_rethrow } from "next/navigation"

import {
  addressErrors,
  fromMedusaAddress,
  receiverOf,
  toMedusaAddress,
  type AddressFormValues,
  type CepLookupResult,
} from "./address-form"
import { onlyDigits } from "./br-documents"
import {
  emailError,
  fromBuyer,
  phoneError,
  toBuyer,
  type Buyer,
  type BuyerFormValues,
} from "./buyer-form"

/**
 * Resultado das ações do checkout. Nunca lançam (fora o redirecionamento do
 * pedido concluído): em produção o Next esconde a mensagem de um erro lançado.
 */
export type CheckoutActionResult =
  | { ok: true }
  | { ok: false; message: string; fields?: Record<string, string> }

type Failure = Extract<CheckoutActionResult, { ok: false }>

const CHECK_FIELDS = "Confira os campos destacados."
const NO_CART = "Não encontramos o seu carrinho. Volte ao carrinho e tente de novo."
const SAVE_FAILED = "Não foi possível salvar agora. Tente de novo."
const NO_BUYER = "Informe os dados do comprador."
const ORDER_FAILED = "Não foi possível criar o pedido. Tente de novo."
const PAYMENT_FAILED = "Não foi possível concluir o pagamento. Tente de novo."

const TEST_PAYMENT_PROVIDER = "pp_system_default"
// Sessão que já serve para concluir: iniciar outra por cima falha quando o
// pagamento já foi autorizado (outra aba concluindo o mesmo carrinho).
const LIVE_SESSION = new Set([
  "pending",
  "requires_more",
  "authorized",
  "captured",
])
const ORDER_CART_FIELDS =
  "id,completed_at,*payment_collection,*payment_collection.payment_sessions"
const CHECKOUT_FIELDS = "id,email,metadata,*shipping_address,*billing_address"

/**
 * Recusa do servidor com o texto dele quando está em pt-BR (quantidade,
 * estoque, comprador, telefone), e a recusa esperada vai para o `warn`. Sem
 * texto aproveitável, `fallback`, e o erro vai para o `error`.
 */
function failure(scope: string, error: unknown, fallback: string): Failure {
  const message = cartErrorMessage(error, fallback)

  if (message === fallback) {
    console.error(`[checkout] ${scope} falhou:`, error)
  } else {
    console.warn(`[checkout] ${scope} recusado:`, message, error)
  }

  return { ok: false, message }
}

const fieldsFailure = (fields: Record<string, string>): Failure => ({
  ok: false,
  message: CHECK_FIELDS,
  fields,
})

const prefixed = (prefix: string, errors: Record<string, string>) =>
  Object.fromEntries(
    Object.entries(errors).map(([field, message]) => [
      `${prefix}.${field}`,
      message,
    ])
  )

/** Comprador salvo no carrinho, se for válido. */
const savedBuyer = (cart: HttpTypes.StoreCart): Buyer | null => {
  const result = toBuyer(fromBuyer(cart.metadata?.buyer))
  return result.ok ? result.buyer : null
}

// O endereço que só tem o telefone (salvo pelo Contato) ainda não foi preenchido.
const isFilled = (address: HttpTypes.StoreCartAddress | null | undefined) =>
  Boolean(address?.address_1)

/** E-mail do carrinho e telefone no endereço de entrega (o Medusa o guarda lá). */
export async function saveContactAction(input: {
  email: string
  phone: string
}): Promise<CheckoutActionResult> {
  const fields: Record<string, string> = {}
  const emailMessage = emailError(input.email)
  const phoneMessage = phoneError(input.phone)

  if (emailMessage) {
    fields.email = emailMessage
  }
  if (phoneMessage) {
    fields.phone = phoneMessage
  }
  if (Object.keys(fields).length > 0) {
    return fieldsFailure(fields)
  }

  try {
    const cart = await retrieveCart(undefined, CHECKOUT_FIELDS)

    if (!cart) {
      return { ok: false, message: NO_CART }
    }

    const phone = onlyDigits(input.phone)
    const shipping = cart.shipping_address
    const billing = cart.billing_address

    await updateCart({
      email: input.email.trim(),
      // Com endereço salvo, troca só o telefone dele.
      shipping_address: shipping?.id
        ? { id: shipping.id, phone }
        : { phone, country_code: "br" },
      ...(billing?.id ? { billing_address: { id: billing.id, phone } } : {}),
    })

    return { ok: true }
  } catch (error) {
    return failure("contato", error, SAVE_FAILED)
  }
}

/**
 * Grava `cart.metadata.buyer`, sem perder as outras chaves do metadata. O
 * buyer é trocado inteiro, então os campos do outro tipo saem. Endereços já
 * preenchidos passam a levar o nome e a empresa do comprador novo.
 */
export async function saveBuyerAction(
  form: BuyerFormValues
): Promise<CheckoutActionResult> {
  const result = toBuyer(form)

  if (!result.ok) {
    return fieldsFailure(result.errors)
  }

  try {
    const cart = await retrieveCart(undefined, CHECKOUT_FIELDS)

    if (!cart) {
      return { ok: false, message: NO_CART }
    }

    const receiver = receiverOf(result.buyer)
    const shipping = cart.shipping_address
    const billing = cart.billing_address
    const phone = shipping?.phone ?? ""

    await updateCart({
      metadata: { ...cart.metadata, buyer: result.buyer },
      ...(isFilled(shipping)
        ? {
            shipping_address: toMedusaAddress(
              fromMedusaAddress(shipping),
              receiver,
              phone
            ),
          }
        : {}),
      ...(isFilled(billing)
        ? {
            billing_address: toMedusaAddress(
              fromMedusaAddress(billing),
              receiver,
              billing?.phone ?? phone
            ),
          }
        : {}),
    })

    return { ok: true }
  } catch (error) {
    return failure("comprador", error, SAVE_FAILED)
  }
}

/**
 * Endereços de entrega e da nota, em nome do comprador salvo e com o telefone
 * do Contato. Com `sameForBilling`, a nota leva o mesmo endereço.
 */
export async function saveAddressAction(input: {
  shipping: AddressFormValues
  sameForBilling: boolean
  billing?: AddressFormValues
}): Promise<CheckoutActionResult> {
  // Sem o endereço da nota, todos os campos dele ficam apontados.
  const billingForm = input.sameForBilling
    ? input.shipping
    : input.billing ?? fromMedusaAddress(null)
  const fields = {
    ...prefixed("shipping", addressErrors(input.shipping)),
    ...(input.sameForBilling
      ? {}
      : prefixed("billing", addressErrors(billingForm))),
  }

  if (Object.keys(fields).length > 0) {
    return fieldsFailure(fields)
  }

  try {
    const cart = await retrieveCart(undefined, CHECKOUT_FIELDS)

    if (!cart) {
      return { ok: false, message: NO_CART }
    }

    const buyer = savedBuyer(cart)
    const phone = cart.shipping_address?.phone ?? ""

    if (!buyer) {
      return { ok: false, message: NO_BUYER }
    }

    const phoneMessage = phoneError(phone)

    if (phoneMessage) {
      return { ok: false, message: phoneMessage }
    }

    const receiver = receiverOf(buyer)
    const shipping = toMedusaAddress(input.shipping, receiver, phone)

    await updateCart({
      shipping_address: shipping,
      billing_address: input.sameForBilling
        ? shipping
        : toMedusaAddress(billingForm, receiver, phone),
    })

    return { ok: true }
  } catch (error) {
    return failure("endereço", error, SAVE_FAILED)
  }
}

const errorStatus = (error: unknown): number | undefined =>
  typeof error === "object" && error !== null && "status" in error
    ? Number((error as { status: unknown }).status)
    : undefined

/**
 * Consulta o CEP no backend. Repassa o IP do cliente, porque o backend limita
 * as consultas por IP. Qualquer falha que não seja "CEP inexistente" vira
 * `unavailable`: o cliente digita o endereço.
 */
export async function lookupCepAction(cep: string): Promise<CepLookupResult> {
  const digits = onlyDigits(cep)

  if (digits.length !== 8) {
    return { status: "unavailable" }
  }

  try {
    const ip = await clientIp()
    const { cep: found } = await sdk.client.fetch<{
      cep: Extract<CepLookupResult, { status: "found" }>["cep"]
    }>(`/store/cep/${digits}`, {
      method: "GET",
      headers: ip ? { "x-forwarded-for": ip } : {},
      cache: "no-store",
    })

    return { status: "found", cep: found }
  } catch (error) {
    const status = errorStatus(error)

    if (status === 404) {
      return { status: "not_found" }
    }

    if (status === 400 || status === 429 || status === 503) {
      console.warn(`[checkout] consulta de CEP indisponível (${status}):`, error)
    } else {
      console.error("[checkout] consulta de CEP falhou:", error)
    }

    return { status: "unavailable" }
  }
}

/** Método de entrega escolhido (a opção de teste, até a 3c). */
export async function saveShippingAction(
  optionId: string
): Promise<CheckoutActionResult> {
  try {
    const cartId = await getCartId()

    if (!cartId) {
      return { ok: false, message: NO_CART }
    }

    await setShippingMethod({ cartId, shippingMethodId: optionId })

    return { ok: true }
  } catch (error) {
    return failure("frete", error, SAVE_FAILED)
  }
}

/** O carrinho foi concluído agora há pouco (lido sem cache)? */
async function completedMeanwhile(cartId: string) {
  const fresh = await retrieveCart(cartId, "id,completed_at", "no-store")

  return Boolean(fresh?.completed_at)
}

/**
 * Inicia o pagamento de teste, se faltar, e conclui o carrinho. Concluído, o
 * `placeOrder` redireciona para `/pedido/:id/confirmado` (o redirecionamento
 * passa adiante). Recusa do servidor volta com o texto dele.
 *
 * Um segundo envio (o carrinho já virou pedido e o cookie dele saiu) vai para
 * a página do pedido recém-criado neste navegador, em vez de dar erro. Com o
 * mesmo carrinho concluído em outra aba, concluir de novo devolve o pedido
 * existente (o Medusa conclui um carrinho uma vez só).
 */
export async function placeOrderAction(): Promise<CheckoutActionResult> {
  let cartId: string | undefined

  try {
    const cart = await retrieveCart(undefined, ORDER_CART_FIELDS)

    if (!cart) {
      // Só sem cookie de carrinho: com um carrinho novo que não carregou
      // (rede), o pedido anterior não é a resposta.
      const orderId = (await getCartId()) ? undefined : await getLastOrderId()

      if (orderId) {
        redirect(`/pedido/${encodeURIComponent(orderId)}/confirmado`)
      }

      return { ok: false, message: NO_CART }
    }

    cartId = cart.id

    const hasSession = (cart.payment_collection?.payment_sessions ?? []).some(
      (session) =>
        session.provider_id === TEST_PAYMENT_PROVIDER &&
        LIVE_SESSION.has(session.status)
    )

    if (!cart.completed_at && !hasSession) {
      await initiatePaymentSession(cart, { provider_id: TEST_PAYMENT_PROVIDER })
    }

    const returned = await placeOrder(cart.id)

    // Sem redirecionar, o Medusa devolveu o carrinho: o pagamento não passou.
    // No log, só as sessões dele: o carrinho traz os dados do comprador.
    console.warn("[checkout] pagamento não autorizado na conclusão", {
      cart_id: returned?.id,
      payment_sessions: (
        returned?.payment_collection?.payment_sessions ?? []
      ).map(({ provider_id, status }) => ({ provider_id, status })),
    })
    return { ok: false, message: PAYMENT_FAILED }
  } catch (error) {
    unstable_rethrow(error)

    // A outra aba concluiu no meio do caminho: o pedido já existe.
    if (cartId && (await completedMeanwhile(cartId))) {
      try {
        await placeOrder(cartId)
      } catch (retryError) {
        unstable_rethrow(retryError)
      }
    }

    return failure("conclusão", error, ORDER_FAILED)
  }
}
