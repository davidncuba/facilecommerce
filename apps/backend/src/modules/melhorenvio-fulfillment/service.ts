import type {
  CalculatedShippingOptionPrice,
  CalculateShippingOptionPriceDTO,
  CreateFulfillmentResult,
  CreateShippingOptionDTO,
  FulfillmentOption,
  Logger,
  ValidateFulfillmentDataContext,
} from "@medusajs/framework/types"
import {
  AbstractFulfillmentProviderService,
  MedusaError,
} from "@medusajs/framework/utils"
import { MelhorEnvioClient } from "../../lib/melhorenvio/client"
import {
  chargedPrice,
  cheapestServiceId,
  expectQuoteForCart,
  forgetQuoteForCart,
  freightRecord,
  getOrQuote,
  latestQuoteForCart,
  recordQuoteForCart,
} from "../../lib/melhorenvio/quote-cache"
import type {
  FreightContext,
  MelhorEnvioService,
} from "../../lib/melhorenvio/types"

export type MelhorEnvioProviderOptions = {
  token: string
  environment: "sandbox" | "production"
  userAgent: string
  services: MelhorEnvioService[]
}

/**
 * Sem cotação, a opção fica sem preço em vez de lançar erro: o Medusa calcula
 * todas as opções juntas, e um erro derrubaria as outras e a atualização do
 * carrinho. Sem `calculated_amount`, o recálculo remove o método de entrega e a
 * inclusão dele é recusada. O tipo do Medusa diz `number`, daí o cast.
 */
const NO_PRICE: CalculatedShippingOptionPrice = {
  calculated_amount: undefined as unknown as number,
  is_calculated_price_tax_inclusive: false,
}

class MelhorEnvioFulfillmentProviderService extends AbstractFulfillmentProviderService {
  static identifier = "melhorenvio"

  protected readonly services_: MelhorEnvioService[]
  protected readonly client_: MelhorEnvioClient

  constructor(
    { logger }: { logger: Logger },
    options: MelhorEnvioProviderOptions
  ) {
    super()
    const { token, environment, userAgent, services } = options
    this.services_ = services
    this.client_ = new MelhorEnvioClient({
      token,
      environment,
      userAgent,
      logger,
    })
  }

  async getFulfillmentOptions(): Promise<FulfillmentOption[]> {
    return this.services_.map(({ id, name, carrier }) => ({
      id: `melhorenvio-${id}`,
      service_id: id,
      name,
      carrier,
    }))
  }

  async validateOption(data: Record<string, unknown>): Promise<boolean> {
    return this.services_.some(({ id }) => id === Number(data.service_id))
  }

  /**
   * O `data` do método de entrega é montado aqui, a partir da cotação do
   * carrinho: nada do que o navegador mandou é aproveitado.
   */
  async validateFulfillmentData(
    optionData: Record<string, unknown>,
    _data: Record<string, unknown>,
    context: ValidateFulfillmentDataContext
  ) {
    const quote = latestQuoteForCart((context as { id?: string }).id ?? "")
    const freight = quote && freightRecord(quote, Number(optionData.service_id))
    if (!freight) {
      throw new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        "Sem cotação de frete para esta opção de entrega."
      )
    }
    return { freight, freight_key: quote.key }
  }

  async canCalculate(_data: CreateShippingOptionDTO): Promise<boolean> {
    return true
  }

  async calculatePrice(
    optionData: CalculateShippingOptionPriceDTO["optionData"],
    _data: CalculateShippingOptionPriceDTO["data"],
    context: CalculateShippingOptionPriceDTO["context"]
  ): Promise<CalculatedShippingOptionPrice> {
    const cartId = context.id as string
    const freight = context.melhorenvio as FreightContext | undefined
    const request = freight?.request
    if (!freight || !request || freight.missing_variant_ids.length) {
      // A cotação anterior do carrinho já não descreve o que está nele.
      forgetQuoteForCart(cartId)
      return { ...NO_PRICE }
    }

    expectQuoteForCart(cartId, freight.cache_key)
    const cached = await getOrQuote(freight.cache_key, async () => {
      const result = await this.client_.calculate(request)
      return {
        key: freight.cache_key,
        result,
        production_days: freight.production_days,
        free_shipping: freight.free_shipping,
        cheapest_service_id: cheapestServiceId(result),
        volumes: request.volumes,
        quoted_at: new Date().toISOString(),
      }
    })
    // Regra de frete grátis e prazo de produção valem os de agora: só o que o
    // Melhor Envio respondeu vem do cache.
    const quote = {
      ...cached,
      production_days: freight.production_days,
      free_shipping: freight.free_shipping,
    }
    recordQuoteForCart(cartId, quote)

    const amount = chargedPrice(quote, Number(optionData.service_id))
    if (amount === null) {
      return { ...NO_PRICE }
    }
    return {
      calculated_amount: amount,
      is_calculated_price_tax_inclusive: true,
    }
  }

  // Atendimento pelo admin só registra: a etiqueta é comprada pelo FacilWork.
  async createFulfillment(
    data: Record<string, unknown>
  ): Promise<CreateFulfillmentResult> {
    return { data, labels: [] }
  }

  async cancelFulfillment() {
    return {}
  }

  async createReturnFulfillment(): Promise<CreateFulfillmentResult> {
    return { data: {}, labels: [] }
  }
}

export default MelhorEnvioFulfillmentProviderService
