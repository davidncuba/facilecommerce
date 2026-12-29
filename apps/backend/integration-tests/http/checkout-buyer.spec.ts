import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import {
  createShippingOptionsWorkflow,
  createShippingProfilesWorkflow,
} from "@medusajs/medusa/core-flows"
import { loadStoreProfile } from "../../src/lib/store-profile"
import { setupWholesaleFixture } from "../helpers/wholesale"

jest.setTimeout(120_000)
const profile = loadStoreProfile(`${__dirname}/../../../../stores/yespack/profile.json`)

const PF = {
  type: "pf",
  document: "52998224725",
  name: "[FICTÍCIO] Maria",
}

const PJ_ISENTO = {
  type: "pj",
  document: "11222333000181",
  name: "[FICTÍCIO] João",
  company_name: "[FICTÍCIO] Empresa Ltda",
  icms: "isento",
}

const ADDRESS = {
  first_name: "[FICTÍCIO]",
  last_name: "Maria",
  address_1: "[FICTÍCIO] Rua Um",
  city: "São Paulo",
  province: "SP",
  postal_code: "01001000",
  country_code: "br",
  phone: "11999999999",
  metadata: { number: "1", neighborhood: "Centro" },
}

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    let fixture: Awaited<ReturnType<typeof setupWholesaleFixture>>
    let shippingOptionId: string

    /** Entrega manual para o Brasil, exigida pelo produto do teste. */
    const createShippingOption = async () => {
      const container = getContainer()
      const link = container.resolve(ContainerRegistrationKeys.LINK)
      const fulfillment = container.resolve(Modules.FULFILLMENT)
      const {
        data: [location],
      } = await container.resolve(ContainerRegistrationKeys.QUERY).graph({
        entity: "stock_location",
        fields: ["id"],
        filters: { name: profile.stockLocation.name },
      })

      const {
        result: [shippingProfile],
      } = await createShippingProfilesWorkflow(container).run({
        input: { data: [{ name: "[FICTÍCIO] Perfil", type: "default" }] },
      })
      await link.create({
        [Modules.PRODUCT]: { product_id: fixture.productId },
        [Modules.FULFILLMENT]: { shipping_profile_id: shippingProfile.id },
      })
      const set = await fulfillment.createFulfillmentSets({
        name: "[FICTÍCIO] Envio",
        type: "shipping",
        service_zones: [
          {
            name: "[FICTÍCIO] Brasil",
            geo_zones: [{ type: "country", country_code: "br" }],
          },
        ],
      })
      await link.create({
        [Modules.STOCK_LOCATION]: { stock_location_id: location.id },
        [Modules.FULFILLMENT]: { fulfillment_set_id: set.id },
      })

      const {
        result: [option],
      } = await createShippingOptionsWorkflow(container).run({
        input: [
          {
            name: "[FICTÍCIO] Entrega",
            price_type: "flat",
            provider_id: "manual_manual",
            service_zone_id: set.service_zones[0].id,
            shipping_profile_id: shippingProfile.id,
            type: { label: "Padrão", description: "Padrão", code: "padrao" },
            prices: [{ currency_code: profile.currency, amount: 10 }],
          },
        ],
      })
      return option.id
    }

    beforeEach(async () => {
      fixture = await setupWholesaleFixture(getContainer(), profile)
      shippingOptionId = await createShippingOption()
    })

    const post = async (url: string, body: unknown) => {
      const res = await api
        .post(url, body, fixture.store)
        .catch((e: any) => e.response)
      return res
    }

    const ok = async (url: string, body: unknown) => {
      const res = await post(url, body)
      expect(res.status).toBe(200)
      return res.data
    }

    /** Carrinho pronto para concluir, com o comprador dado. */
    const checkout = async (buyer?: object, phone?: string) => {
      const address = { ...ADDRESS, phone }
      const { cart } = await ok("/store/carts", { region_id: fixture.regionId })
      await ok(`/store/carts/${cart.id}/line-items`, {
        variant_id: fixture.variantId,
        quantity: 1,
      })
      await ok(`/store/carts/${cart.id}`, {
        email: "comprador@example.com",
        shipping_address: address,
        billing_address: address,
        ...(buyer && { metadata: { buyer } }),
      })
      await ok(`/store/carts/${cart.id}/shipping-methods`, {
        option_id: shippingOptionId,
      })
      const { payment_collection } = await ok("/store/payment-collections", {
        cart_id: cart.id,
      })
      await ok(
        `/store/payment-collections/${payment_collection.id}/payment-sessions`,
        { provider_id: "pp_system_default" }
      )
      return post(`/store/carts/${cart.id}/complete`, {})
    }

    it.each([
      ["sem comprador", undefined, "Informe os dados do comprador."],
      [
        "com CPF inválido",
        { ...PF, document: "52998224724" },
        "CPF inválido. Confira o número.",
      ],
      [
        "de PJ contribuinte sem inscrição estadual",
        { ...PJ_ISENTO, icms: "contribuinte" },
        "Informe a inscrição estadual: até 20 números, pontos, traços ou barras.",
      ],
    ])("recusa a conclusão %s", async (_case, buyer, message) => {
      const res = await checkout(buyer, ADDRESS.phone)

      expect(res.status).toBe(400)
      expect(res.data.message).toBe(message)
    })

    it("recusa a conclusão sem telefone", async () => {
      const res = await checkout(PF)

      expect(res.status).toBe(400)
      expect(res.data.message).toBe("Informe um telefone com DDD.")
    })

    it("aceita o telefone com máscara", async () => {
      const res = await checkout(PF, "(11) 98765-4321")

      expect(res.status).toBe(200)
      expect(res.data.type).toBe("order")
    })

    it.each([
      ["PF", PF],
      ["PJ isento", PJ_ISENTO],
    ])("cria o pedido de %s com o comprador", async (_case, buyer) => {
      const res = await checkout(buyer, ADDRESS.phone)

      expect(res.status).toBe(200)
      expect(res.data.type).toBe("order")
      const order = await getContainer()
        .resolve(Modules.ORDER)
        .retrieveOrder(res.data.order.id)
      expect(order.metadata?.buyer).toEqual(buyer)
    })
  },
})
