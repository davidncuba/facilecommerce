import { medusaIntegrationTestRunner, TestEventUtils } from "@medusajs/test-utils"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { loadStoreProfile } from "../../src/lib/store-profile"
import { simulateMelhorEnvio } from "../helpers/fake-melhorenvio"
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

const PJ_CONTRIBUINTE = {
  ...PJ_ISENTO,
  icms: "contribuinte",
  state_registration: "123.456.789",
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

    /** Opção do Melhor Envio criada pelo seed, ligada ao produto do teste. */
    const useSeededShippingOption = async () => {
      const container = getContainer()
      const {
        data: [option],
      } = await container.resolve(ContainerRegistrationKeys.QUERY).graph({
        entity: "shipping_option",
        fields: ["id", "shipping_profile_id"],
        filters: { name: "Correios PAC" },
      })
      await container.resolve(ContainerRegistrationKeys.LINK).create({
        [Modules.PRODUCT]: { product_id: fixture.productId },
        [Modules.FULFILLMENT]: { shipping_profile_id: option.shipping_profile_id },
      })
      return option.id
    }

    afterEach(() => jest.restoreAllMocks())

    beforeEach(async () => {
      simulateMelhorEnvio()
      fixture = await setupWholesaleFixture(getContainer(), profile)
      shippingOptionId = await useSeededShippingOption()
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

    /** Id de um carrinho pronto para concluir, com o comprador dado. */
    const prepare = async (buyer?: object, phone?: string) => {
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
      return cart.id as string
    }

    const complete = (cartId: string) =>
      post(`/store/carts/${cartId}/complete`, {})

    /** Carrinho pronto para concluir, com o comprador dado, concluído. */
    const checkout = async (buyer?: object, phone?: string) =>
      complete(await prepare(buyer, phone))

    /** Conclui o carrinho e espera os subscribers de `order.placed`. */
    const completeAndSettle = async (cartId: string) => {
      const placed = TestEventUtils.waitSubscribersExecution(
        "order.placed",
        getContainer().resolve(Modules.EVENT_BUS)
      )
      const res = await complete(cartId)
      expect(res.status).toBe(200)
      expect(res.data.type).toBe("order")
      await placed
      return res.data.order.id as string
    }

    const orderBuyer = async (orderId: string) => {
      const {
        data: [order],
      } = await getContainer()
        .resolve(ContainerRegistrationKeys.QUERY)
        .graph({ entity: "order", fields: ["metadata"], filters: { id: orderId } })
      return order.metadata?.buyer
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

    it.each([
      ["PF", PF, { type: "pf", document_end: "725" }],
      ["PJ contribuinte", PJ_CONTRIBUINTE, { type: "pj", document_end: "181" }],
    ])(
      "o carrinho concluído de %s guarda só a dica do documento; o pedido, o comprador inteiro",
      async (_case, buyer, hint) => {
        const cartId = await prepare(buyer, ADDRESS.phone)
        const orderId = await completeAndSettle(cartId)

        const res = await api.get(`/store/carts/${cartId}`, fixture.store)
        expect(res.data.cart.metadata.buyer).toEqual(hint)
        const served = JSON.stringify(res.data.cart)
        for (const value of [buyer.document, buyer.name, "123.456.789"]) {
          expect(served).not.toContain(value)
        }
        expect(await orderBuyer(orderId)).toEqual(buyer)

        // Repetir a conclusão do carrinho limpo devolve o mesmo pedido.
        const again = await complete(cartId)
        expect(again.status).toBe(200)
        expect(again.data.type).toBe("order")
        expect(again.data.order.id).toBe(orderId)
      }
    )

    it("concluir duas vezes seguidas devolve o mesmo pedido", async () => {
      const cartId = await prepare(PF, ADDRESS.phone)

      const first = await complete(cartId)
      const second = await complete(cartId)

      expect(first.status).toBe(200)
      expect(second.status).toBe(200)
      expect(second.data.type).toBe("order")
      expect(second.data.order.id).toBe(first.data.order.id)
    })

    it("duas conclusões ao mesmo tempo criam um pedido só", async () => {
      const cartId = await prepare(PF, ADDRESS.phone)

      const results = await Promise.all([complete(cartId), complete(cartId)])

      expect(results.map((res) => [res.status, res.data.type])).toEqual([
        [200, "order"],
        [200, "order"],
      ])
      expect(results[1].data.order.id).toBe(results[0].data.order.id)
      const orders = await getContainer().resolve(Modules.ORDER).listOrders({})
      expect(orders).toHaveLength(1)
    })
  },
})
