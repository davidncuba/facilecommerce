import type {
  AuthorizePaymentInput,
  AuthorizePaymentOutput,
  BigNumberInput,
  CancelPaymentInput,
  CancelPaymentOutput,
  CapturePaymentInput,
  CapturePaymentOutput,
  DeletePaymentInput,
  DeletePaymentOutput,
  GetPaymentStatusInput,
  GetPaymentStatusOutput,
  InitiatePaymentInput,
  InitiatePaymentOutput,
  RefundPaymentInput,
  RefundPaymentOutput,
  RetrievePaymentInput,
  RetrievePaymentOutput,
  UpdatePaymentInput,
  UpdatePaymentOutput,
  WebhookActionResult,
} from "@medusajs/framework/types"
import { createHash } from "crypto"
import {
  AbstractPaymentProvider,
  BigNumber,
  MedusaError,
} from "@medusajs/framework/utils"
import type { Logger } from "@medusajs/framework/types"
import { verifyAdoptionToken } from "../../lib/mercadopago/adoption"
import { buildCheckoutOrder, type MpOrderBrand } from "../../lib/mercadopago/build-order"
import { readCheckoutExtras } from "../../lib/mercadopago/payer"
import {
  createMercadoPagoClient,
  MercadoPagoError,
  type MercadoPagoClient,
} from "../../lib/mercadopago/client"
import {
  isOpen,
  paidBaseCents,
  sessionStatusFor,
  toCents,
} from "../../lib/mercadopago/order-state"
import type { MpOrder } from "../../lib/mercadopago/types"

export type MercadoPagoProviderOptions = {
  accessToken: string
  /** Assina também a adoção de uma Order existente (`adoptionToken`). */
  webhookSecret: string
  apiUrl?: string
  storeUrl: string
  /** Título, categoria e texto da fatura, do perfil da loja. */
  brand: MpOrderBrand
  /** Só para os testes unitários. */
  client?: MercadoPagoClient
}

type SessionData = Record<string, unknown> | undefined

/** Entradas que não ficam gravadas na sessão. */
const DROPPED_INPUT = {
  adopt_token: undefined,
  payer: undefined,
  item_description: undefined,
  registration_date: undefined,
}

/** O Medusa passa valores como número, texto, BigNumber ou `raw_amount`. */
const cents = (amount: BigNumberInput) => toCents(new BigNumber(amount).numeric)

const decimal = (value: number) => (value / 100).toFixed(2)

const text = (value: unknown) =>
  typeof value === "string" && value ? value : undefined

/** O Mercado Pago aceita até 64 caracteres em `X-Idempotency-Key`. */
const MAX_IDEMPOTENCY_KEY = 64

/**
 * A chave como está, ou o sha256 dela (64 caracteres hex) quando passa do
 * limite. Continua determinística, e o carrinho segue dentro do que é hasheado.
 */
export function idempotencyKey(raw: string): string {
  return raw.length <= MAX_IDEMPOTENCY_KEY
    ? raw
    : createHash("sha256").update(raw).digest("hex")
}

function notAllowed(message: string): MedusaError {
  return new MedusaError(MedusaError.Types.NOT_ALLOWED, message)
}

function invalid(message: string): MedusaError {
  return new MedusaError(MedusaError.Types.INVALID_DATA, message)
}

/**
 * Checkout Pro pela API de Orders. O provider nunca estorna fora de
 * `refundPayment` e nunca cancela uma Order paga.
 */
export default class MercadoPagoPaymentProviderService extends AbstractPaymentProvider<MercadoPagoProviderOptions> {
  static identifier = "mercadopago"

  private readonly client_: MercadoPagoClient
  private readonly storeUrl_: string
  private readonly brand_: MpOrderBrand
  private readonly webhookSecret_: string
  private readonly logger_?: Logger

  constructor(
    cradle: Record<string, unknown>,
    options: MercadoPagoProviderOptions
  ) {
    super(cradle, options)
    this.storeUrl_ = options.storeUrl
    this.brand_ = options.brand
    this.webhookSecret_ = options.webhookSecret
    this.logger_ = cradle.logger as Logger | undefined
    this.client_ =
      options.client ??
      createMercadoPagoClient({
        accessToken: options.accessToken,
        baseUrl: options.apiUrl,
      })
  }

  /**
   * Com `data.mp_order_id`, adota a Order existente em vez de criar outra. Só o
   * servidor pode pedir isso (`data.adopt_token`). O total não é comparado: a
   * Order divergente também é adotada, para o pedido sair marcado.
   */
  async initiatePayment({
    amount,
    currency_code,
    data,
    context,
  }: InitiatePaymentInput): Promise<InitiatePaymentOutput> {
    if (currency_code.toLowerCase() !== "brl") {
      throw invalid("O Mercado Pago só aceita BRL")
    }
    const cartId = text(data?.cart_id)
    if (!cartId) {
      throw invalid("Mercado Pago: a sessão precisa de cart_id")
    }

    const adoptedId = text(data?.mp_order_id)
    let order: MpOrder
    if (adoptedId) {
      if (
        !verifyAdoptionToken(
          this.webhookSecret_,
          adoptedId,
          cartId,
          data?.adopt_token
        )
      ) {
        throw notAllowed("Mercado Pago: adoção de Order não autorizada")
      }
      order = await this.client_.getOrder(adoptedId)
      if (order.external_reference !== cartId) {
        throw notAllowed("Mercado Pago: a Order é de outro carrinho")
      }
    } else {
      const email = text(data?.email) ?? context?.customer?.email
      if (!email) {
        throw invalid("Mercado Pago: a sessão precisa de email")
      }
      // A chave leva o carrinho: uma chave repetida devolve a Order existente,
      // e ela nunca pode ser a de outro carrinho.
      const key =
        text(data?.session_id) ??
        context?.idempotency_key ??
        decimal(cents(amount))
      order = await this.createOrder_(
        { cartId, email, cents: cents(amount), data },
        `${cartId}:${key}`
      )
    }

    return {
      id: order.id,
      // O módulo grava a entrada junto com a saída: o token não pode ficar, e
      // os dados do comprador também não (a Store API serve a sessão a quem
      // tem o id do carrinho).
      data: { ...this.sessionData_(order, cartId), ...DROPPED_INPUT },
    }
  }

  async updatePayment({
    amount,
    currency_code,
    data,
    context,
  }: UpdatePaymentInput): Promise<UpdatePaymentOutput> {
    const next = cents(amount)
    if (next === toCents(String(data?.amount))) {
      return { data }
    }

    const id = text(data?.mp_order_id)
    if (id) {
      const current = await this.client_.getOrder(id)
      const status = sessionStatusFor(current)
      if (isOpen(current)) {
        await this.client_.cancelOrder(id, idempotencyKey(`cancel-${id}`))
      } else if (status !== "canceled" && status !== "error") {
        // Paga ou em processamento: a referência a ela não pode se perder.
        return { data }
      }
    }

    const created = await this.initiatePayment({
      amount,
      currency_code,
      context,
      data: {
        ...data,
        mp_order_id: undefined,
        // Outra chave: a sessão é a mesma, mas o corpo do pedido mudou.
        session_id: `${id ?? data?.cart_id}-${decimal(next)}`,
      },
    })
    return { data: { ...data, ...created.data } }
  }

  /** Uma Order de outro carrinho nunca autoriza a sessão. */
  async authorizePayment({
    data,
  }: AuthorizePaymentInput): Promise<AuthorizePaymentOutput> {
    const id = text(data?.mp_order_id)
    if (!id) {
      return { status: "pending", data }
    }
    const order = await this.client_.getOrder(id)
    if (!this.ownedBy_(order, data)) {
      throw notAllowed("Mercado Pago: a Order é de outro carrinho")
    }
    return { status: sessionStatusFor(order), data }
  }

  /**
   * `canceled` é seguro também para uma Order reembolsada: o core só grava o
   * status na sessão, sem chamar estorno nem cancelamento no provider.
   */
  async getPaymentStatus({
    data,
  }: GetPaymentStatusInput): Promise<GetPaymentStatusOutput> {
    const id = text(data?.mp_order_id)
    if (!id) {
      return { status: "pending", data }
    }
    const order = await this.client_.getOrder(id)
    if (!this.ownedBy_(order, data)) {
      return { status: "error", data }
    }
    return { status: sessionStatusFor(order), data }
  }

  /** A captura é automática no Mercado Pago; aqui só o Medusa a registra. */
  async capturePayment({
    data,
  }: CapturePaymentInput): Promise<CapturePaymentOutput> {
    return { data }
  }

  async cancelPayment({
    data,
  }: CancelPaymentInput): Promise<CancelPaymentOutput> {
    await this.cancelIfUnpaid_(data)
    return { data }
  }

  async deletePayment({
    data,
  }: DeletePaymentInput): Promise<DeletePaymentOutput> {
    const order = await this.cancelIfUnpaid_(data)
    const status = order && sessionStatusFor(order)
    if (order && (status === "authorized" || (status === "pending" && !isOpen(order)))) {
      // A sessão some, a Order paga (ou em processamento) fica: o job a acha
      // pelo registro feito na criação da sessão.
      this.logger_?.error(
        `Mercado Pago: sessão apagada com a Order ${order.id} ${order.status}/${order.status_detail} (carrinho ${text(data?.cart_id) ?? "?"}); a Order não foi cancelada`
      )
    }
    return { data }
  }

  /** O único lugar que devolve dinheiro. */
  async refundPayment({
    amount,
    data,
    context,
  }: RefundPaymentInput): Promise<RefundPaymentOutput> {
    const id = text(data?.mp_order_id)
    if (!id) {
      throw invalid("Mercado Pago: pagamento sem Order")
    }
    const order = await this.client_.getOrder(id)
    // Já devolvido pelo painel do MP: o Medusa só registra.
    if (order.status === "refunded") {
      return { data }
    }

    const payment = order.transactions?.payments?.find(
      (item) => item.status === "processed"
    )
    if (!payment) {
      throw invalid("Mercado Pago: não há pagamento aprovado para estornar")
    }

    const value = cents(amount)
    const key = idempotencyKey(
      context?.idempotency_key ?? `refund-${id}-${decimal(value)}`
    )
    // Pedir mais do que o pago (total divergente) devolve tudo o que foi pago.
    if (value >= paidBaseCents(order)) {
      await this.client_.refundOrder(id, key)
    } else {
      await this.client_.refundOrder(id, key, {
        transactionId: payment.id,
        amount: decimal(value),
      })
    }
    return { data }
  }

  async retrievePayment({
    data,
  }: RetrievePaymentInput): Promise<RetrievePaymentOutput> {
    return { data }
  }

  /** O webhook é tratado só pela reconciliação, nunca pelo fluxo do core. */
  async getWebhookActionAndData(
    _payload: Parameters<
      AbstractPaymentProvider["getWebhookActionAndData"]
    >[0]
  ): Promise<WebhookActionResult> {
    return { action: "not_supported" }
  }

  /**
   * Cria a Order com o comprador, a fatura e o 3DS. Se o MP recusar o pedido
   * (400), tenta uma vez sem os dados que vêm do comprador, com outra chave:
   * um campo do comprador nunca impede o pagamento. 3DS e fatura continuam.
   */
  private async createOrder_(
    input: { cartId: string; email: string; cents: number; data: SessionData },
    key: string
  ): Promise<MpOrder> {
    const body = (plain: boolean) =>
      buildCheckoutOrder({
        cartId: input.cartId,
        amount: input.cents / 100,
        email: input.email,
        storeUrl: this.storeUrl_,
        brand: this.brand_,
        ...readCheckoutExtras(input.data),
        plain,
      })
    try {
      return await this.client_.createOrder(body(false), idempotencyKey(key))
    } catch (error) {
      if (!(error instanceof MercadoPagoError) || error.status !== 400) {
        throw error
      }
      // Erro, não aviso: se passar a acontecer sempre, a Order perde os dados
      // do antifraude sem ninguém notar.
      this.logger_?.error(
        `Mercado Pago recusou a Order com os dados do comprador (${error.code ?? "sem código"}); ` +
          "tentando sem eles"
      )
      return await this.client_.createOrder(body(true), idempotencyKey(`${key}:basico`))
    }
  }

  private ownedBy_(order: MpOrder, data: SessionData): boolean {
    const cartId = text(data?.cart_id)
    return !!cartId && order.external_reference === cartId
  }

  private sessionData_(order: MpOrder, cartId: string) {
    return {
      mp_order_id: order.id,
      checkout_url: order.checkout_url ?? "",
      amount: decimal(toCents(order.total_amount)),
      cart_id: cartId,
    }
  }

  /** Cancela a Order ainda aberta e devolve o estado consultado. */
  private async cancelIfUnpaid_(data: SessionData): Promise<MpOrder | undefined> {
    const id = text(data?.mp_order_id)
    if (!id) {
      return undefined
    }
    const order = await this.client_.getOrder(id)
    if (isOpen(order)) {
      await this.client_.cancelOrder(id, idempotencyKey(`cancel-${id}`))
    }
    return order
  }
}
