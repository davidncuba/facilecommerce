import { beforeEach, describe, expect, it, vi } from "vitest"

const complete = vi.fn()
const fetch = vi.fn()
const removeCartId = vi.fn()
const setLastOrderId = vi.fn()

vi.mock("@lib/config", () => ({
  sdk: {
    client: { fetch: (...args: unknown[]) => fetch(...args) },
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
const { listCartShippingMethods } = await import("../fulfillment")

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

describe("listCartShippingMethods", () => {
  it("pede o metadata da opção, onde fica o prazo de entrega", async () => {
    fetch.mockResolvedValue({ shipping_options: [] })

    await listCartShippingMethods("cart_1")

    expect(fetch.mock.calls[0][1].query).toEqual({
      cart_id: "cart_1",
      fields: "+metadata",
    })
  })

  it("falha na leitura: null, com o erro no log", async () => {
    const failure = new Error("HTTP 500")
    const error = vi.spyOn(console, "error").mockImplementation(() => {})
    fetch.mockRejectedValue(failure)

    await expect(listCartShippingMethods("cart_1")).resolves.toBeNull()
    expect(error).toHaveBeenCalledWith(expect.any(String), failure)
    error.mockRestore()
  })
})
