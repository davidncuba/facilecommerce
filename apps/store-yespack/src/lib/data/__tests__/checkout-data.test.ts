import { beforeEach, describe, expect, it, vi } from "vitest"

const complete = vi.fn()
const removeCartId = vi.fn()
const setLastOrderId = vi.fn()

vi.mock("@lib/config", () => ({
  sdk: {
    store: { cart: { complete: (...args: unknown[]) => complete(...args) } },
  },
}))
vi.mock("../cookies", () => ({
  getAuthHeaders: async () => ({}),
  getCacheOptions: async (tag: string) => ({ tags: [`${tag}-abc`] }),
  getCacheTag: async (tag: string) => `${tag}-abc`,
  getCartId: async () => "cart_1",
  removeCartId: () => removeCartId(),
  setCartId: async () => {},
  setLastOrderId: (id: string) => setLastOrderId(id),
}))
vi.mock("next/cache", () => ({ revalidateTag: () => {} }))

const { placeOrder } = await import("../cart")

describe("placeOrder", () => {
  beforeEach(() => {
    complete.mockReset()
    removeCartId.mockReset()
    setLastOrderId.mockReset()
  })

  it("pedido criado: tira o carrinho do cookie e vai para a página sem país", async () => {
    complete.mockResolvedValue({
      type: "order",
      order: { id: "order_1", shipping_address: { country_code: "br" } },
    })

    await expect(placeOrder()).rejects.toMatchObject({
      digest: expect.stringContaining(";/pedido/order_1/confirmado;"),
    })
    expect(removeCartId).toHaveBeenCalled()
    // Um segundo envio acha o pedido por este cookie.
    expect(setLastOrderId).toHaveBeenCalledWith("order_1")
  })
})
