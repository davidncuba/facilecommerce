import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { MAX_FREIGHT_UNITS } from "../../src/lib/shipping/freight-context"
import { buildVolumes } from "../../src/lib/shipping/volumes"
import { loadStoreProfile } from "../../src/lib/store-profile"
import { FREE_SHIPPING_MODULE } from "../../src/modules/free-shipping"
import type FreeShippingModuleService from "../../src/modules/free-shipping/service"
import { simulateMelhorEnvio } from "../helpers/fake-melhorenvio"
import { setupWholesaleFixture } from "../helpers/wholesale"

jest.setTimeout(120_000)
const profile = loadStoreProfile(`${__dirname}/../../../../stores/yespack/profile.json`)

const BUYER = { type: "pf", document: "52998224725", name: "[FICTÍCIO] Maria" }

const address = (postalCode: string, province = "SP") => ({
  first_name: "[FICTÍCIO]",
  last_name: "Maria",
  address_1: "[FICTÍCIO] Rua Um",
  city: "São Paulo",
  province,
  postal_code: postalCode,
  country_code: "br",
  phone: "11999999999",
})

/** Frete grátis para o Sudeste, sem mínimo nem período. */
const SOUTHEAST = {
  enabled: true,
  min_subtotal: null,
  starts_on: null,
  ends_on: null,
  states: ["SP", "RJ", "MG", "ES"],
}

// O cache de cotações vive no processo, entre os testes: cada carrinho usa um
// CEP próprio para o teste ver a resposta simulada dele.
let nextPostalCode = 1000000
const postalCode = () => String(++nextPostalCode).padStart(8, "0")
let nextIp = 0

/** As chaves do valor honrado quando a cotação confirma o valor pago. */
const NOT_HONORED = {
  honored: null,
  honored_reason: null,
  current_quote: null,
}

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    let fixture: Awaited<ReturnType<typeof setupWholesaleFixture>>
    let melhorEnvio: ReturnType<typeof simulateMelhorEnvio>
    let optionIds: Record<string, string>
    let headers: Record<string, string>

    afterEach(() => jest.restoreAllMocks())

    beforeEach(async () => {
      melhorEnvio = simulateMelhorEnvio()
      const container = getContainer()
      fixture = await setupWholesaleFixture(container, profile)
      // Cada teste conta o limite por IP à parte.
      headers = {
        ...fixture.store.headers,
        "x-forwarded-for": `10.0.0.${++nextIp}`,
      }
      const { data: options } = await container
        .resolve(ContainerRegistrationKeys.QUERY)
        .graph({
          entity: "shipping_option",
          fields: ["id", "name", "shipping_profile_id"],
        })
      optionIds = Object.fromEntries(options.map((o) => [o.name, o.id]))
      await container.resolve(ContainerRegistrationKeys.LINK).create({
        [Modules.PRODUCT]: { product_id: fixture.productId },
        [Modules.FULFILLMENT]: {
          shipping_profile_id: options[0].shipping_profile_id,
        },
      })
    })

    const post = (url: string, body: unknown) =>
      api.post(url, body, { headers }).catch((e: any) => e.response)

    const ok = async (url: string, body: unknown) => {
      const res = await post(url, body)
      expect(res.status).toBe(200)
      return res.data
    }

    const freight = async (cartId: string) => {
      const res = await api.get(`/store/carts/${cartId}/freight`, { headers })
      expect(res.status).toBe(200)
      return res.data
    }

    const newCart = async (
      cep = postalCode(),
      { quantity = 1, province = "SP", variantId = "" } = {}
    ) => {
      const { cart } = await ok("/store/carts", { region_id: fixture.regionId })
      await ok(`/store/carts/${cart.id}/line-items`, {
        variant_id: variantId || fixture.variantId,
        quantity,
      })
      await ok(`/store/carts/${cart.id}`, {
        email: "comprador@example.com",
        shipping_address: address(cep, province),
        billing_address: address(cep, province),
        metadata: { buyer: BUYER },
      })
      return cart.id as string
    }

    const getCart = async (cartId: string) =>
      (await api.get(`/store/carts/${cartId}`, { headers })).data.cart

    const choose = (cartId: string, name = "Correios PAC", data?: object) =>
      post(`/store/carts/${cartId}/shipping-methods`, {
        option_id: optionIds[name],
        ...(data && { data }),
      })

    const setQuantity = async (cartId: string, quantity: number) => {
      const { items } = await getCart(cartId)
      await ok(`/store/carts/${cartId}/line-items/${items[0].id}`, { quantity })
    }

    const pay = async (cartId: string) => {
      const { payment_collection } = await ok("/store/payment-collections", {
        cart_id: cartId,
      })
      await ok(
        `/store/payment-collections/${payment_collection.id}/payment-sessions`,
        { provider_id: "pp_system_default" }
      )
    }

    const complete = async (cartId: string) => {
      await pay(cartId)
      return post(`/store/carts/${cartId}/complete`, {})
    }

    const orderShipping = async (orderId: string) => {
      const order = await getContainer()
        .resolve(Modules.ORDER)
        .retrieveOrder(orderId, { relations: ["shipping_methods"] })
      expect(order.shipping_methods).toHaveLength(1)
      const [method] = order.shipping_methods!
      return { amount: Number(method.amount), data: method.data as any }
    }

    /** Os volumes esperados de `quantity` unidades da variante da fixture. */
    const volumesOf = (quantity: number) => {
      const built = buildVolumes([
        {
          variant_id: fixture.variantId,
          quantity,
          length_cm: 20,
          width_cm: 20,
          thickness_cm: 0.04,
          weight_g: 12,
          grammage_gsm: null,
          unit_price: 2.5,
          production_days: 3,
        },
      ])
      return built.ok ? built.volumes : []
    }

    const realNow = Date.now.bind(Date)
    let elapsed = 0
    afterEach(() => (elapsed = 0))

    /** Passa da validade do cache de cotações; cada chamada soma à anterior. */
    const expireQuoteCache = () => {
      elapsed += 11 * 60_000
      jest.spyOn(Date, "now").mockImplementation(() => realNow() + elapsed)
    }

    /** O registro gravado no método de entrega do carrinho. */
    const cartFreight = async (cartId: string) => {
      const [method] = await getContainer()
        .resolve(Modules.CART)
        .listShippingMethods({ cart_id: cartId })
      return method.data!.freight
    }

    /** Conclui um carrinho já com a sessão de pagamento. */
    const finish = async (cartId: string) => {
      const res = await post(`/store/carts/${cartId}/complete`, {})
      expect(res.data.type).toBe("order")
      return orderShipping(res.data.order.id)
    }

    const saveRule = (rule: typeof SOUTHEAST) =>
      api.post("/admin/free-shipping", rule, fixture.admin)

    describe("GET /store/carts/:id/freight", () => {
      it("cota o CEP e devolve as quatro opções com o prazo total", async () => {
        const cep = postalCode()
        const res = await freight(await newCart(cep))

        expect(res.status).toBe("ok")
        expect(res.production_days).toBe(3)
        expect(
          res.options.sort((a: any, b: any) => a.amount - b.amount)
        ).toEqual(
          [
            ["Correios PAC", "Correios", 25, 5],
            ["Jadlog .Package", "Jadlog", 30, 4],
            ["Jadlog .Com", "Jadlog", 35, 3],
            ["Correios SEDEX", "Correios", 40, 2],
          ].map(([name, carrier, amount, days]) => ({
            shipping_option_id: optionIds[name as string],
            name,
            carrier,
            amount,
            real_amount: amount,
            free: false,
            carrier_days: days,
            total_days: 3 + (days as number),
          }))
        )
        // Uma chamada só para as quatro opções, com a origem da loja.
        expect(melhorEnvio.requests).toEqual([
          expect.objectContaining({
            from: { postal_code: profile.stockLocation.address.postal_code },
            to: { postal_code: cep },
          }),
        ])
      })

      it("com a regra do Sudeste, só a mais barata é grátis; em PE, nenhuma", async () => {
        await saveRule(SOUTHEAST)

        const sp = await freight(await newCart(postalCode(), { province: "sp" }))
        const free = sp.options.filter((o: any) => o.free)
        expect(free).toEqual([
          expect.objectContaining({
            name: "Correios PAC",
            amount: 0,
            real_amount: 25,
          }),
        ])
        expect(sp.options).toHaveLength(4)

        const pe = await freight(await newCart(postalCode(), { province: "PE" }))
        expect(pe.options).toHaveLength(4)
        expect(pe.options.filter((o: any) => o.free || o.amount === 0)).toEqual([])
      })

      it("desligar a regra vale no próximo cálculo", async () => {
        await saveRule(SOUTHEAST)
        const cartId = await newCart()
        expect((await freight(cartId)).options.some((o: any) => o.free)).toBe(true)

        await saveRule({ ...SOUTHEAST, enabled: false })

        expect((await freight(cartId)).options.some((o: any) => o.free)).toBe(false)
      })

      it("Melhor Envio fora: unavailable, sem opções; volta na nova tentativa", async () => {
        melhorEnvio.down = true
        const cartId = await newCart()
        expect(await freight(cartId)).toEqual({
          status: "unavailable",
          production_days: 3,
          options: [],
        })

        melhorEnvio.down = false
        expect((await freight(cartId)).status).toBe("ok")
      })

      it("só erros na resposta: no_service", async () => {
        melhorEnvio.failing = () => [1, 2, 3, 4]
        expect(await freight(await newCart())).toEqual({
          status: "no_service",
          production_days: 3,
          options: [],
        })
      })

      it("serviço com erro não aparece", async () => {
        melhorEnvio.failing = () => [1]
        const res = await freight(await newCart())
        expect(res.options.map((o: any) => o.name).sort()).toEqual([
          "Correios SEDEX",
          "Jadlog .Com",
          "Jadlog .Package",
        ])
      })

      it("serviço que saiu do perfil não aparece, mesmo com a opção no banco", async () => {
        const directory = mkdtempSync(join(tmpdir(), "perfil-"))
        const path = join(directory, "profile.json")
        const { services } = profile.shipping!.melhorEnvio!
        writeFileSync(
          path,
          JSON.stringify({
            ...profile,
            shipping: {
              melhorEnvio: { services: services.filter((s) => s.id !== 1) },
            },
          })
        )
        const original = process.env.STORE_PROFILE_PATH
        try {
          process.env.STORE_PROFILE_PATH = path
          const res = await freight(await newCart())

          expect(res.status).toBe("ok")
          expect(res.options.map((o: any) => o.name).sort()).toEqual([
            "Correios SEDEX",
            "Jadlog .Com",
            "Jadlog .Package",
          ])
        } finally {
          process.env.STORE_PROFILE_PATH = original
          rmSync(directory, { recursive: true })
        }
      })

      it("item sem folha: missing_data, sem chamar o Melhor Envio", async () => {
        const cartId = await newCart()
        await getContainer()
          .resolve(Modules.PRODUCT)
          .updateProductVariants(fixture.variantId, { length: null })
        melhorEnvio.requests.length = 0

        expect(await freight(cartId)).toEqual({
          status: "missing_data",
          production_days: 0,
          options: [],
        })
        expect(melhorEnvio.requests).toEqual([])
      })

      it("acima do teto de unidades: missing_data, sem chamar o Melhor Envio", async () => {
        const cartId = await newCart(postalCode(), {
          quantity: MAX_FREIGHT_UNITS + 1,
        })
        expect((await freight(cartId)).status).toBe("missing_data")
        expect(melhorEnvio.requests).toEqual([])
      })

      it("carrinho sem CEP: no_address", async () => {
        const { cart } = await ok("/store/carts", { region_id: fixture.regionId })
        await ok(`/store/carts/${cart.id}/line-items`, {
          variant_id: fixture.variantId,
          quantity: 1,
        })
        expect(await freight(cart.id)).toEqual({
          status: "no_address",
          production_days: 3,
          options: [],
        })
        expect(melhorEnvio.requests).toEqual([])
      })

      it("carrinho inexistente responde 404", async () => {
        const res = await api
          .get("/store/carts/cart_inexistente/freight", { headers })
          .catch((e: any) => e.response)
        expect(res.status).toBe(404)
      })
    })

    describe("método de entrega", () => {
      it("o pedido guarda o frete completo, montado no servidor", async () => {
        const cartId = await newCart()
        const res = await choose(cartId, "Correios PAC", {
          freight: { real_price: 0.01, charged_price: 0.01, volumes: [] },
          freight_key: "forjada",
        })
        expect(res.status).toBe(200)
        const completed = await complete(cartId)
        expect(completed.data.type).toBe("order")

        const shipping = await orderShipping(completed.data.order.id)
        expect(shipping.amount).toBe(25)
        expect(shipping.data.freight).toEqual({
          service_id: 1,
          name: "PAC",
          carrier: "Correios",
          real_price: 25,
          charged_price: 25,
          free_shipping: false,
          carrier_days: 5,
          production_days: 3,
          total_days: 8,
          volumes: volumesOf(1),
          quoted_at: expect.any(String),
          ...NOT_HONORED,
        })
        expect(shipping.data.freight_key).not.toBe("forjada")
      })

      it("frete grátis: o pedido guarda o preço real e o cobrado", async () => {
        await saveRule(SOUTHEAST)
        const cartId = await newCart()
        await choose(cartId)
        const completed = await complete(cartId)

        const shipping = await orderShipping(completed.data.order.id)
        expect(shipping.amount).toBe(0)
        expect(shipping.data.freight).toMatchObject({
          real_price: 25,
          charged_price: 0,
          free_shipping: true,
        })
      })

      it("mudar a quantidade depois de escolher: valor e registro são os da cotação nova", async () => {
        const cartId = await newCart()
        await choose(cartId)

        // 200 x 12 g = 2,4 kg: 3 kg no volume, R$ 2,00 a mais.
        await setQuantity(cartId, 200)
        const completed = await complete(cartId)
        expect(completed.data.type).toBe("order")

        const shipping = await orderShipping(completed.data.order.id)
        expect(shipping.amount).toBe(27)
        expect(shipping.data.freight).toMatchObject({
          real_price: 27,
          charged_price: 27,
          volumes: volumesOf(200),
        })
      })

      it("cotação igual na conclusão: sem marca de valor honrado", async () => {
        const cartId = await newCart()
        await choose(cartId)
        await pay(cartId)
        expireQuoteCache()

        const shipping = await finish(cartId)

        expect(shipping.amount).toBe(25)
        expect(shipping.data.freight).toMatchObject({ charged_price: 25 })
        expect(shipping.data.freight).toMatchObject(NOT_HONORED)
      })

      it("o pagamento fixa o registro no carrinho como ele está", async () => {
        const cartId = await newCart()
        await choose(cartId)
        await setQuantity(cartId, 200)
        expireQuoteCache()

        await pay(cartId)

        expect(await cartFreight(cartId)).toMatchObject({
          real_price: 27,
          charged_price: 27,
          volumes: volumesOf(200),
        })
      })

      it("regra desligada depois de escolher: honra o frete grátis", async () => {
        await saveRule(SOUTHEAST)
        const cartId = await newCart()
        await choose(cartId)
        await pay(cartId)
        await saveRule({ ...SOUTHEAST, enabled: false })

        const shipping = await finish(cartId)

        expect(shipping.amount).toBe(0)
        expect(shipping.data.freight).toMatchObject({
          real_price: 25,
          charged_price: 0,
          free_shipping: true,
          honored: true,
          honored_reason: "rule_ended",
          current_quote: { real_price: 25, carrier_days: 5, total_days: 8 },
        })
      })

      it("preço do Melhor Envio mudou depois do pagamento: honra o valor pago", async () => {
        const cartId = await newCart()
        await choose(cartId)
        await setQuantity(cartId, 200)
        await pay(cartId)
        expireQuoteCache()
        melhorEnvio.increase = 0.4

        const shipping = await finish(cartId)

        expect(shipping.amount).toBe(27)
        expect(shipping.data.freight).toMatchObject({
          real_price: 27,
          charged_price: 27,
          volumes: volumesOf(200),
          honored: true,
          honored_reason: "price_changed",
          current_quote: { real_price: 27.4 },
        })
      })

      it("Melhor Envio fora na conclusão: honra o valor pago", async () => {
        const cartId = await newCart()
        await choose(cartId)
        await pay(cartId)
        expireQuoteCache()
        melhorEnvio.down = true

        const shipping = await finish(cartId)

        expect(shipping.amount).toBe(25)
        expect(shipping.data.freight).toMatchObject({
          real_price: 25,
          charged_price: 25,
          volumes: volumesOf(1),
          honored: true,
          honored_reason: "melhorenvio_unavailable",
        })
        expect(shipping.data.freight.current_quote).toBeNull()
      })

      /**
       * Conclusão que falha depois da conferência do frete (a autorização do
       * pagamento cai uma vez): o registro da primeira tentativa fica no carrinho.
       */
      const failedCompletion = async (cartId: string) => {
        const authorize = jest
          .spyOn(
            getContainer().resolve(Modules.PAYMENT),
            "authorizePaymentSession"
          )
          .mockRejectedValueOnce(new Error("autorização fora do ar"))
        const res = await post(`/store/carts/${cartId}/complete`, {})
        expect(authorize).toHaveBeenCalledTimes(1)
        expect(res.data.type).not.toBe("order")
        authorize.mockRestore()
      }

      it("nova tentativa confirmada apaga a marca de honrado da anterior", async () => {
        const cartId = await newCart()
        await choose(cartId)
        await pay(cartId)
        expireQuoteCache()
        melhorEnvio.down = true
        await failedCompletion(cartId)
        expect(await cartFreight(cartId)).toMatchObject({
          honored: true,
          honored_reason: "melhorenvio_unavailable",
        })

        melhorEnvio.down = false
        const shipping = await finish(cartId)

        expect(shipping.data.freight).toMatchObject(NOT_HONORED)
        expect(await cartFreight(cartId)).toMatchObject(NOT_HONORED)
      })

      it("nova tentativa sem cotação não guarda a cotação da anterior", async () => {
        const cartId = await newCart()
        await choose(cartId)
        await pay(cartId)
        expireQuoteCache()
        melhorEnvio.increase = 0.4
        await failedCompletion(cartId)
        expect(await cartFreight(cartId)).toMatchObject({
          honored_reason: "price_changed",
          current_quote: { real_price: 25.4 },
        })

        expireQuoteCache()
        melhorEnvio.down = true
        const shipping = await finish(cartId)

        const honored = {
          honored: true,
          honored_reason: "melhorenvio_unavailable",
          current_quote: null,
        }
        expect(shipping.data.freight).toMatchObject(honored)
        expect(await cartFreight(cartId)).toMatchObject(honored)
      })

      it("método sem o registro do servidor não conclui", async () => {
        const cartId = await newCart()
        await choose(cartId)
        await pay(cartId)
        const [method] = (await getCart(cartId)).shipping_methods
        // Só o registro some, como em um método gravado sem passar pela cotação.
        await getContainer()
          .resolve(Modules.CART)
          .updateShippingMethods([
            { id: method.id, data: { freight: null, freight_key: null } },
          ])
        melhorEnvio.down = true
        expireQuoteCache()

        const res = await post(`/store/carts/${cartId}/complete`, {})

        expect(res.status).toBe(400)
        expect(res.data.message).toContain("Escolha a entrega de novo")
      })

      it("recálculo sem preço para o serviço remove o método e impede concluir", async () => {
        const cartId = await newCart()
        await choose(cartId)
        // Acima de 1 kg o PAC deixa de atender.
        melhorEnvio.failing = ({ volumes }) => (volumes[0].weight > 1 ? [1] : [])

        await setQuantity(cartId, 200)

        expect((await getCart(cartId)).shipping_methods).toEqual([])
        const completed = await complete(cartId)
        expect(completed.data.type).not.toBe("order")
        const orders = await getContainer().resolve(Modules.ORDER).listOrders({})
        expect(orders).toEqual([])
      })

      it("Melhor Envio fora no recálculo remove o método", async () => {
        const cartId = await newCart()
        await choose(cartId)
        melhorEnvio.down = true

        await setQuantity(cartId, 200)

        expect((await getCart(cartId)).shipping_methods).toEqual([])
      })

      it("recusa incluir uma opção sem preço", async () => {
        melhorEnvio.failing = () => [1]
        const cartId = await newCart()

        const res = await choose(cartId)

        expect(res.status).toBe(400)
        expect((await getCart(cartId)).shipping_methods).toEqual([])
        const calculated = await post(
          `/store/shipping-options/${optionIds["Correios PAC"]}/calculate`,
          { cart_id: cartId }
        )
        expect(calculated.data.shipping_option.amount).toBeUndefined()
      })
    })

    describe("limite por IP", () => {
      it.each([
        [
          "a rota de frete",
          120,
          (id: string) => api.get(`/store/carts/${id}/freight`, { headers }),
        ],
        [
          "o cálculo de uma opção",
          30,
          (id: string) =>
            api.post(
              `/store/shipping-options/${optionIds["Correios PAC"]}/calculate`,
              { cart_id: id },
              { headers }
            ),
        ],
      ])("limita %s a %i em 10 minutos", async (_case, limit, call) => {
        const { cart } = await ok("/store/carts", { region_id: fixture.regionId })
        for (let i = 0; i < limit; i++) {
          expect((await call(cart.id)).status).toBe(200)
        }
        const res = await call(cart.id).catch((e: any) => e.response)
        expect(res.status).toBe(429)
      })
    })

    it("a rota de especificações do admin aceita produção de 0 dias", async () => {
      const res = await api.post(
        `/admin/products/${fixture.productId}/specs`,
        { product: { production_days: 0 } },
        fixture.admin
      )
      expect(res.status).toBe(200)
      expect(res.data.product.production_days).toBe(0)
      const quoted = await freight(await newCart())
      expect(quoted.production_days).toBe(0)
    })
  },
})
