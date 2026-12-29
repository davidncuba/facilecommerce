import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const addToCart = vi.fn()
const retrieveCart = vi.fn()

vi.mock("@lib/data/cart", () => ({
  addToCart: (...args: unknown[]) => addToCart(...args),
  retrieveCart: (...args: unknown[]) => retrieveCart(...args),
}))

const { addToCartAction } = await import("../actions")

describe("addToCartAction", () => {
  beforeEach(() => {
    addToCart.mockReset()
    retrieveCart.mockReset()
    addToCart.mockResolvedValue(undefined)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it("sem carrinho para ler, a quantidade no carrinho é null", async () => {
    retrieveCart.mockResolvedValue(null)

    await expect(
      addToCartAction({ variantId: "variant_1", quantity: 10 })
    ).resolves.toEqual({ ok: true, inCart: null })
  })

  it("devolve as caixas da variante no carrinho", async () => {
    retrieveCart.mockResolvedValue({
      items: [{ variant_id: "variant_1", quantity: 30 }],
    })

    await expect(
      addToCartAction({ variantId: "variant_1", quantity: 10 })
    ).resolves.toEqual({ ok: true, inCart: 30 })
  })

  it("recusa esperada vai para o warn com o erro original", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {})
    const error = new Error("A quantidade mínima deste produto é 10 caixas.")
    addToCart.mockRejectedValue(error)

    await expect(
      addToCartAction({ variantId: "variant_1", quantity: 5 })
    ).resolves.toEqual({
      ok: false,
      message: "A quantidade mínima deste produto é 10 caixas.",
    })
    expect(warn).toHaveBeenCalledWith(
      expect.any(String),
      "A quantidade mínima deste produto é 10 caixas.",
      error
    )
  })
})
