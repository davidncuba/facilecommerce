"use server"

import { sdk } from "@lib/config"
import {
  initiatePaymentSession,
  placeOrder,
  retrieveCart,
  setShippingMethod,
  updateCart,
} from "@lib/data/cart"
import {
  getCacheTag,
  getCartId,
  getLastOrderId,
  removeCartId,
  setLastOrderId,
} from "@lib/data/cookies"
import {
  MERCADOPAGO_PROVIDER_ID,
  syncMercadoPagoCart,
  type SyncState,
} from "@lib/data/mercadopago"
import { cartErrorMessage } from "@lib/yespack/cart-messages"
import { backendHeaders } from "@lib/yespack/backend-headers"
import { clientIp } from "@lib/yespack/client-ip"
import type { HttpTypes } from "@medusajs/types"
import { revalidateTag } from "next/cache"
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
import { RECEBIDO } from "./payment-copy"

/**
 * Resultado das ações do checkout. Nunca lançam (fora os redirecionamentos,
 * para o Mercado Pago e para o pedido concluído): em produção o Next esconde a mensagem de um erro lançado.
 */
export type CheckoutActionResult =
  | { ok: true }
  | { ok: false; message: string; fields?: Record<string, string> }

type Failure = Extract<CheckoutActionResult, { ok: false }>

const CHECK_FIELDS = "Confira os campos destacados."
const NO_CART = "Não encontramos o seu carrinho. Volte ao carrinho e tente de novo."
const SAVE_FAILED = "Não foi possível salvar agora. Tente de novo."
const NO_BUYER = "Informe os dados do comprador."
const PAYMENT_FAILED = "Não foi possível concluir o pagamento. Tente de novo."

// Sessão que ainda vale: iniciar outra por cima cancela a Order no MP.
const LIVE_SESSION = new Set([
  "pending",
  "requires_more",
  "authorized",
  "captured",
])
const PAYMENT_CART_FIELDS =
  "id,email,total,metadata,completed_at,*payment_collection,*payment_collection.payment_sessions"
const confirmedPath = (orderId: string) =>
  `/pedido/${encodeURIComponent(orderId)}/confirmado`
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
    const { cep: found } = await sdk.client.fetch<{
      cep: Extract<CepLookupResult, { status: "found" }>["cep"]
    }>(`/store/cep/${digits}`, {
      method: "GET",
      headers: backendHeaders(await clientIp()),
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

const cents = (value: unknown) => Math.round(Number(value) * 100)

/** O carrinho virou pedido: grava o último pedido e apaga o cookie dele. */
async function finishOrder(orderId: string) {
  for (const tag of ["carts", "orders"]) {
    revalidateTag(await getCacheTag(tag), { expire: 0 })
  }
  await setLastOrderId(orderId)
  await removeCartId()
}

/** `checkout_url` de uma sessão viva do Mercado Pago com o total de agora. */
function checkoutUrl(
  sessions: HttpTypes.StorePaymentSession[] | undefined,
  total: number
): string | undefined {
  for (const session of sessions ?? []) {
    const { checkout_url, amount } = session.data ?? {}

    if (
      session.provider_id === MERCADOPAGO_PROVIDER_ID &&
      LIVE_SESSION.has(session.status) &&
      cents(amount) === cents(total) &&
      typeof checkout_url === "string" &&
      checkout_url
    ) {
      return checkout_url
    }
  }
}

/**
 * Leva o cliente ao Mercado Pago, com a sessão viva do mesmo total (se o
 * backend confirmar que a Order ainda aceita pagamento) ou uma nova. O pedido é criado pelo backend quando o pagamento é aprovado.
 *
 * Um segundo envio (o carrinho já virou pedido) vai para a página do pedido:
 * com o carrinho concluído, concluir de novo devolve o pedido existente; sem o
 * cookie dele, vale o pedido recém-criado neste navegador.
 */
export async function payWithMercadoPagoAction(): Promise<CheckoutActionResult> {
  let cartId: string | undefined

  try {
    const cart = await retrieveCart(undefined, PAYMENT_CART_FIELDS, "no-store")

    if (!cart) {
      // Só sem cookie de carrinho: com um carrinho novo que não carregou
      // (rede), o pedido anterior não é a resposta.
      const orderId = (await getCartId()) ? undefined : await getLastOrderId()

      if (orderId) {
        redirect(confirmedPath(orderId))
      }

      return { ok: false, message: NO_CART }
    }

    cartId = cart.id

    if (
      (cart as HttpTypes.StoreCart & { completed_at?: string | null })
        .completed_at
    ) {
      // Concluído, o `placeOrder` redireciona para o pedido.
      await placeOrder(cart.id)
      return { ok: false, message: PAYMENT_FAILED }
    }

    // Já pago e sem pedido: nada de cobrar de novo.
    if (cart.metadata?.payment_received) {
      return { ok: false, message: RECEBIDO }
    }

    let url = checkoutUrl(
      cart.payment_collection?.payment_sessions,
      cart.total
    )

    // A sessão segue `pending` no Medusa com a Order expirada ou recusada:
    // quem sabe se ela ainda aceita pagamento é o sync.
    if (url) {
      const sync = await syncMercadoPagoCart(cart.id)

      if (sync.state === "placed") {
        await finishOrder(sync.order_id)
        redirect(confirmedPath(sync.order_id))
      }
      if (sync.state === "received") {
        return { ok: false, message: RECEBIDO }
      }
      if (sync.state !== "waiting" || !sync.checkout_url) {
        url = undefined
      }
    }

    if (!url) {
      const { payment_collection } = await initiatePaymentSession(cart, {
        provider_id: MERCADOPAGO_PROVIDER_ID,
        data: { email: cart.email, cart_id: cart.id },
      })
      url = checkoutUrl(payment_collection?.payment_sessions, cart.total)
    }

    if (!url) {
      console.error("[checkout] sessão do Mercado Pago sem checkout_url", {
        cart_id: cart.id,
      })
      return { ok: false, message: PAYMENT_FAILED }
    }

    redirect(url)
  } catch (error) {
    unstable_rethrow(error)

    // O backend recusa outra sessão (409) para um carrinho já pago.
    if (error instanceof Error && error.message.includes(RECEBIDO)) {
      return { ok: false, message: RECEBIDO }
    }

    // O pedido saiu no meio do caminho (webhook ou outra aba).
    if (cartId && (await completedMeanwhile(cartId))) {
      try {
        await placeOrder(cartId)
      } catch (retryError) {
        unstable_rethrow(retryError)
      }
    }

    return failure("pagamento", error, PAYMENT_FAILED)
  }
}

/** `no_cart`: este navegador não tem carrinho nem pedido para consultar. */
export type ReturnState = SyncState | { state: "no_cart" }

/**
 * A página de retorno pergunta pelo pedido. Com ele criado, grava o último
 * pedido e apaga o cookie do carrinho (só uma action pode mexer em cookies).
 * Nunca lança: sem resposta, o cliente continua esperando.
 */
export async function syncPaymentAction(): Promise<ReturnState> {
  try {
    const cartId = await getCartId()

    if (!cartId) {
      // O carrinho já virou pedido neste navegador (página recarregada).
      const orderId = await getLastOrderId()

      return orderId
        ? { state: "placed", order_id: orderId }
        : { state: "no_cart" }
    }

    const sync = await syncMercadoPagoCart(cartId)

    if (sync.state === "placed") {
      await finishOrder(sync.order_id)

      return { state: "placed", order_id: sync.order_id }
    }

    return { state: sync.state }
  } catch (error) {
    console.warn("[checkout] consulta do pagamento falhou:", error)
    return { state: "waiting" }
  }
}
