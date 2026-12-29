import { beforeEach, describe, expect, it, vi } from "vitest"

const fetch = vi.fn()

vi.mock("server-only", () => ({}))
vi.mock("@lib/config", () => ({
  sdk: { client: { fetch: (...args: unknown[]) => fetch(...args) } },
}))
vi.mock("../cookies", () => ({ getAuthHeaders: async () => ({}) }))

const { retrieveConfirmedOrder } = await import("../order-confirmation")

const order = { id: "order_1", display_id: 1, cart: { id: "cart_1" } }
const buyer = { type: "pf", document: "52998224725", name: "Maria" }
const httpError = (status: number) =>
  Object.assign(new Error(`HTTP ${status}`), { status })

const respond = (cart: () => Promise<unknown>) =>
  fetch.mockImplementation((path: string) =>
    path.startsWith("/store/orders/") ? Promise.resolve({ order }) : cart()
  )

describe("retrieveConfirmedOrder", () => {
  beforeEach(() => {
    fetch.mockReset()
    vi.restoreAllMocks()
  })

  it("devolve o pedido e só o documento mascarado do comprador", async () => {
    respond(async () => ({ cart: { metadata: { buyer } } }))

    const result = await retrieveConfirmedOrder("order_1")

    expect(result?.order).toEqual(order)
    expect(result?.document).toEqual({ type: "pf", masked: "•••.•••.••7-25" })
    expect(JSON.stringify(result)).not.toContain("52998224725")
    expect(fetch).toHaveBeenCalledWith(
      "/store/orders/order_1",
      expect.objectContaining({
        query: { fields: "+cart.id" },
        cache: "no-store",
      })
    )
    expect(fetch).toHaveBeenCalledWith("/store/carts/cart_1", expect.anything())
  })

  it.each([
    [
      "só a dica (o carrinho já foi limpo)",
      { type: "pf", document_end: "725" },
    ],
    ["o comprador inteiro (antes da limpeza)", buyer],
  ])("mascara o documento com %s", async (_case, saved) => {
    respond(async () => ({ cart: { metadata: { buyer: saved } } }))

    const result = await retrieveConfirmedOrder("order_1")

    expect(result?.document).toEqual({ type: "pf", masked: "•••.•••.••7-25" })
  })

  it("dica de PJ vira a máscara do CNPJ", async () => {
    respond(async () => ({
      cart: { metadata: { buyer: { type: "pj", document_end: "181" } } },
    }))

    const result = await retrieveConfirmedOrder("order_1")

    expect(result?.document).toEqual({
      type: "pj",
      masked: "••.•••.•••/•••1-81",
    })
  })

  it("comprador sem documento: pedido sem a linha do documento", async () => {
    respond(async () => ({ cart: { metadata: { buyer: { type: "pf" } } } }))

    const result = await retrieveConfirmedOrder("order_1")

    expect(result?.document).toBeNull()
  })

  it("pedido que não existe → null, com aviso", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {})
    fetch.mockRejectedValue(httpError(404))

    await expect(retrieveConfirmedOrder("order_x")).resolves.toBeNull()
    expect(warn).toHaveBeenCalled()
  })

  it("id fora do formato não chega à API", async () => {
    await expect(retrieveConfirmedOrder("..")).resolves.toBeNull()
    expect(fetch).not.toHaveBeenCalled()
  })

  it("falha do backend não vira 'não encontrado'", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {})
    fetch.mockRejectedValue(httpError(500))

    await expect(retrieveConfirmedOrder("order_1")).rejects.toThrow("HTTP 500")
    expect(error).toHaveBeenCalled()
  })

  it("carrinho ilegível: o pedido aparece sem o documento", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {})
    respond(async () => {
      throw httpError(500)
    })

    const result = await retrieveConfirmedOrder("order_1")

    expect(result).toEqual({ order, document: null })
    expect(error).toHaveBeenCalled()
  })
})
