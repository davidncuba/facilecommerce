import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { Modules } from "@medusajs/framework/utils"
import { addToCartWorkflow } from "@medusajs/medusa/core-flows"
import { loadStoreProfile } from "../../src/lib/store-profile"
import {
  createPricedProducts,
  setupWholesaleFixture,
} from "../helpers/wholesale"

jest.setTimeout(120_000)
const profile = loadStoreProfile(`${__dirname}/../../../../stores/yespack/profile.json`)

const MINIMUM = "A quantidade mínima deste produto é 10 caixas."
const MULTIPLE = "Este produto é vendido em múltiplos de 5 caixas."

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    let fixture: Awaited<ReturnType<typeof setupWholesaleFixture>>

    beforeEach(async () => {
      fixture = await setupWholesaleFixture(getContainer(), profile)
    })

    const post = (url: string, body: unknown) =>
      api.post(url, body, fixture.store).catch((e: any) => e.response)

    const saveSpecs = async (productId: string, body: unknown) => {
      const res = await api.post(
        `/admin/products/${productId}/specs`,
        body,
        fixture.admin
      )
      expect(res.status).toBe(200)
    }

    /** Mínimo 10 e passo 5 no produto, herdados pela variante. */
    const restrict = () =>
      saveSpecs(fixture.productId, {
        product: { min_quantity: 10, step_quantity: 5 },
      })

    const createCart = async () =>
      (await post("/store/carts", { region_id: fixture.regionId })).data.cart

    const add = (
      cartId: string,
      quantity: number,
      extra: object = {},
      variantId = fixture.variantId
    ) =>
      post(`/store/carts/${cartId}/line-items`, {
        variant_id: variantId,
        quantity,
        ...extra,
      })

    const update = (cartId: string, lineId: string, quantity: number) =>
      post(`/store/carts/${cartId}/line-items/${lineId}`, { quantity })

    const lines = async (cartId: string) =>
      (
        await getContainer()
          .resolve(Modules.CART)
          .listLineItems({ cart_id: cartId }, { take: null })
      )
        .map((line) => Number(line.quantity))
        .sort((a, b) => a - b)

    const expectRefused = (res: any, message: string) => {
      expect(res.status).toBe(400)
      expect(res.data.message).toBe(message)
    }

    it("valida a quantidade final na adição e na alteração", async () => {
      await restrict()
      const cart = await createCart()

      expectRefused(await add(cart.id, 5), MINIMUM)
      expect(await lines(cart.id)).toEqual([])

      const added = await add(cart.id, 10)
      expect(added.status).toBe(200)
      const lineId = added.data.cart.items[0].id

      expectRefused(await add(cart.id, 3), MULTIPLE)
      expect(await lines(cart.id)).toEqual([10])

      const updated = await update(cart.id, lineId, 15)
      expect(updated.status).toBe(200)
      expect(updated.data.cart.items[0].quantity).toBe(15)

      expectRefused(await update(cart.id, lineId, 12), MULTIPLE)
      expectRefused(await update(cart.id, lineId, 5), MINIMUM)
      expect(await lines(cart.id)).toEqual([15])

      const more = await add(cart.id, 5)
      expect(more.status).toBe(200)
      expect(await lines(cart.id)).toEqual([20])

      const removed = await update(cart.id, lineId, 0)
      expect(removed.status).toBe(200)
      expect(await lines(cart.id)).toEqual([])
    })

    it("soma as linhas separadas da mesma variante", async () => {
      await restrict()
      const cart = await createCart()
      await add(cart.id, 10)

      // Metadata diferente: o core cria outra linha em vez de juntar.
      const extra = { metadata: { arte: "[FICTÍCIO] B" } }
      expectRefused(await add(cart.id, 3, extra), MULTIPLE)
      const second = await add(cart.id, 5, extra)
      expect(second.status).toBe(200)
      expect(await lines(cart.id)).toEqual([5, 10])

      const line = second.data.cart.items.find((item: any) => item.quantity === 5)
      expectRefused(await update(cart.id, line.id, 7), MULTIPLE)
      expect((await update(cart.id, line.id, 10)).status).toBe(200)
      expect(await lines(cart.id)).toEqual([10, 10])
    })

    it("soma itens repetidos numa mesma execução do workflow", async () => {
      await restrict()
      const cart = await createCart()
      const run = (quantities: number[]) =>
        addToCartWorkflow(getContainer()).run({
          input: {
            cart_id: cart.id,
            items: quantities.map((quantity) => ({
              variant_id: fixture.variantId,
              quantity,
            })),
          },
          throwOnError: false,
        })

      expect((await run([5, 3])).errors[0].error.message).toBe(MINIMUM)
      expect((await run([5, 5])).errors).toEqual([])
    })

    it("usa a regra de cada variante do carrinho", async () => {
      await restrict()
      const [other] = await createPricedProducts(
        getContainer(),
        profile,
        fixture.salesChannelId,
        [3]
      )
      const cart = await createCart()
      expect((await add(cart.id, 10)).status).toBe(200)
      expect((await add(cart.id, 1, {}, other.variants[0].id)).status).toBe(200)
    })

    it("valida os itens enviados na criação do carrinho", async () => {
      await restrict()
      const create = (quantities: number[]) =>
        post("/store/carts", {
          region_id: fixture.regionId,
          items: quantities.map((quantity) => ({
            variant_id: fixture.variantId,
            quantity,
          })),
        })

      expectRefused(await create([5]), MINIMUM)
      expectRefused(await create([10, 3]), MULTIPLE)
      expect((await create([10])).status).toBe(200)
    })

    /** Comprador, telefone e sessão de pagamento, exigidos na conclusão. */
    const complete = async (cartId: string) => {
      const buyer = { type: "pf", document: "52998224725", name: "[FICTÍCIO] Maria" }
      await post(`/store/carts/${cartId}`, {
        metadata: { buyer },
        shipping_address: { phone: "11987654321" },
      })
      const { payment_collection } = (
        await post("/store/payment-collections", { cart_id: cartId })
      ).data
      const session = await post(
        `/store/payment-collections/${payment_collection.id}/payment-sessions`,
        { provider_id: "pp_system_default" }
      )
      expect(session.status).toBe(200)
      return post(`/store/carts/${cartId}/complete`, {})
    }

    it("recusa a conclusão depois de remover uma das linhas", async () => {
      await restrict()
      const cart = await createCart()
      const first = await add(cart.id, 10, { metadata: { arte: "[FICTÍCIO] A" } })
      await add(cart.id, 5, { metadata: { arte: "[FICTÍCIO] B" } })

      const removed = await api.delete(
        `/store/carts/${cart.id}/line-items/${first.data.cart.items[0].id}`,
        fixture.store
      )
      expect(removed.status).toBe(200)
      expect(await lines(cart.id)).toEqual([5])

      expectRefused(await complete(cart.id), MINIMUM)
    })

    it("recusa a conclusão quando o mínimo sobe depois", async () => {
      const cart = await createCart()
      expect((await add(cart.id, 5)).status).toBe(200)
      await restrict()

      expectRefused(await complete(cart.id), MINIMUM)
    })

    it("conclui um carrinho válido e repete o pedido já criado", async () => {
      await restrict()
      const cart = await createCart()
      await add(cart.id, 10)

      const done = await complete(cart.id)
      expect(done.status).toBe(200)
      expect(done.data.type).toBe("order")

      await saveSpecs(fixture.productId, {
        product: { min_quantity: 20, step_quantity: 5 },
      })
      const again = await post(`/store/carts/${cart.id}/complete`, {})
      expect(again.status).toBe(200)
      expect(again.data.order.id).toBe(done.data.order.id)
    })

    it("aceita qualquer quantidade sem especificação", async () => {
      const cart = await createCart()
      expect((await add(cart.id, 1)).status).toBe(200)
      expect((await add(cart.id, 2)).status).toBe(200)
      expect(await lines(cart.id)).toEqual([3])
    })

    it("nunca usa o preço enviado pelo cliente", async () => {
      const cart = await createCart()
      const res = await add(cart.id, 1, { unit_price: 0.01 })

      expect(res.status).toBe(400)
      expect(await lines(cart.id)).toEqual([])
    })
  },
})
