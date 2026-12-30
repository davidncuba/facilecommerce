import type { CalculateShippingOptionPriceDTO } from "@medusajs/framework/types"
import MelhorEnvioFulfillmentProviderService from "../../src/modules/melhorenvio-fulfillment/service"

const BASE_URL = "https://sandbox.melhorenvio.com.br"

/** Cotações fictícias dos quatro serviços do perfil. */
const QUOTES = [
  { id: 1, name: "PAC", price: "25.00", delivery_time: 5, company: { name: "Correios" } },
  { id: 2, name: "SEDEX", price: "40.00", delivery_time: 2, company: { name: "Correios" } },
  { id: 3, name: ".Package", price: "30.00", delivery_time: 4, company: { name: "Jadlog" } },
  { id: 4, name: ".Com", price: "35.00", delivery_time: 3, company: { name: "Jadlog" } },
]

/**
 * Simula o Melhor Envio para os testes que fecham pedido: o `fetch` para a API
 * responde as cotações acima (o resto segue para o `fetch` de verdade) e o
 * provider recebe o contexto de cotação que o hook de cálculo ainda não monta.
 * Com o contexto do hook presente, ele prevalece. Desfaça com
 * `jest.restoreAllMocks()`.
 */
export function simulateMelhorEnvio() {
  const realFetch = global.fetch
  jest.spyOn(global, "fetch").mockImplementation(async (input, init) =>
    String(input).startsWith(BASE_URL)
      ? new Response(JSON.stringify(QUOTES), { status: 200 })
      : realFetch(input, init)
  )

  const provider = MelhorEnvioFulfillmentProviderService.prototype
  const calculatePrice = provider.calculatePrice
  jest.spyOn(provider, "calculatePrice").mockImplementation(function (
    this: MelhorEnvioFulfillmentProviderService,
    optionData,
    data,
    context
  ) {
    return calculatePrice.call(this, optionData, data, {
      melhorenvio: {
        request: {
          from_postal_code: "03001000",
          to_postal_code: "01001000",
          volumes: [
            { weight_kg: 1, length_cm: 30, width_cm: 20, height_cm: 10, insurance_value: 10 },
          ],
          services: QUOTES.map((q) => q.id),
        },
        missing_variant_ids: [],
        production_days: 3,
        free_shipping: false,
        cache_key: "teste-melhorenvio",
      },
      ...context,
    } as CalculateShippingOptionPriceDTO["context"])
  })
}
