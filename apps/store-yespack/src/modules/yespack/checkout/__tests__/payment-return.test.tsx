import { act, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const syncPaymentAction = vi.fn()
const replace = vi.fn()
const router = { replace }

vi.mock("../actions", () => ({
  syncPaymentAction: () => syncPaymentAction(),
}))
vi.mock("next/navigation", () => ({ useRouter: () => router }))

const { default: PaymentReturn } = await import("../payment-return")

const TITULO = "Aguardando pagamento"
const TEXTO =
  "Seu pedido é confirmado assim que o PIX for pago. O código vale por 1 dia."
const CONFIRMANDO =
  "Pagamento recebido, estamos confirmando. Você pode fechar esta página: o pedido é confirmado assim que o Mercado Pago avisar."
const RECEBIDO =
  "Recebemos seu pagamento, vamos entrar em contato para confirmar o pedido."

const advance = (ms: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })

const renderReturn = async (result: "aprovado" | "pendente") => {
  const view = render(<PaymentReturn result={result} />)
  await advance(0)
  return view
}

beforeEach(() => {
  vi.useFakeTimers()
  syncPaymentAction.mockReset()
  replace.mockReset()
  syncPaymentAction.mockResolvedValue({ state: "waiting" })
})

afterEach(() => {
  vi.useRealTimers()
})

describe("PaymentReturn", () => {
  it("aprovado: a cada 5 s, até 60 s, e depois CONFIRMANDO", async () => {
    await renderReturn("aprovado")
    expect(syncPaymentAction).toHaveBeenCalledTimes(1)
    expect(screen.queryByText(CONFIRMANDO)).toBeNull()

    await advance(4999)
    expect(syncPaymentAction).toHaveBeenCalledTimes(1)
    await advance(1)
    expect(syncPaymentAction).toHaveBeenCalledTimes(2)

    await advance(54999)
    expect(screen.queryByText(CONFIRMANDO)).toBeNull()
    await advance(1)
    expect(screen.getByText(CONFIRMANDO)).toBeInTheDocument()

    const calls = syncPaymentAction.mock.calls.length
    expect(calls).toBeLessThanOrEqual(13)
    await advance(60_000)
    expect(syncPaymentAction).toHaveBeenCalledTimes(calls)
  })

  it("pendente: mostra o texto do PIX e consulta a cada 10 s enquanto aberto", async () => {
    const { unmount } = await renderReturn("pendente")

    expect(screen.getByRole("heading", { name: TITULO })).toBeInTheDocument()
    expect(screen.getByText(TEXTO)).toBeInTheDocument()

    await advance(9999)
    expect(syncPaymentAction).toHaveBeenCalledTimes(1)
    await advance(1)
    expect(syncPaymentAction).toHaveBeenCalledTimes(2)
    await advance(300_000)
    expect(syncPaymentAction).toHaveBeenCalledTimes(32)
    expect(screen.getByText(TEXTO)).toBeInTheDocument()

    unmount()
    await advance(60_000)
    expect(syncPaymentAction).toHaveBeenCalledTimes(32)
  })

  it.each(["aprovado", "pendente"] as const)(
    "%s: placed navega para o pedido",
    async (result) => {
      syncPaymentAction
        .mockResolvedValueOnce({ state: "waiting" })
        .mockResolvedValue({ state: "placed", order_id: "order_1" })
      await renderReturn(result)
      await advance(10_000)

      expect(replace).toHaveBeenCalledWith("/pedido/order_1/confirmado")
      const calls = syncPaymentAction.mock.calls.length
      await advance(60_000)
      expect(syncPaymentAction).toHaveBeenCalledTimes(calls)
    }
  )

  it.each([
    ["received", RECEBIDO],
    ["none", CONFIRMANDO],
  ])("%s: mostra o texto e para de consultar", async (state, copy) => {
    syncPaymentAction.mockResolvedValue({ state })
    await renderReturn("pendente")

    expect(screen.getByText(copy)).toBeInTheDocument()
    expect(screen.queryByText(TEXTO)).toBeNull()
    await advance(60_000)
    expect(syncPaymentAction).toHaveBeenCalledTimes(1)
  })

  it("falha na rede não vira erro: tenta de novo", async () => {
    syncPaymentAction.mockRejectedValueOnce(new Error("Failed to fetch"))
    await renderReturn("pendente")
    await advance(10_000)

    expect(syncPaymentAction).toHaveBeenCalledTimes(2)
    expect(screen.getByText(TEXTO)).toBeInTheDocument()
  })
})
