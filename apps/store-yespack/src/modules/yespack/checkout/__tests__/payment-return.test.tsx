import { act, render, screen } from "@testing-library/react"
import { CART_UPDATED_EVENT } from "@lib/util/cart-events"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const syncPaymentAction = vi.fn()
const replace = vi.fn()
const router = { replace }
const cartUpdated = vi.fn()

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

const NAO_ENCONTRADO =
  "Não encontramos o pagamento. Se o PIX expirou ou a compra não foi concluída, volte ao carrinho e tente de novo."

const expectNotFound = () => {
  expect(screen.getByText(NAO_ENCONTRADO)).toBeInTheDocument()
  expect(
    screen.getByRole("link", { name: "Voltar ao carrinho" })
  ).toHaveAttribute("href", "/carrinho")
  expect(screen.queryByText(CONFIRMANDO)).toBeNull()
}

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
  cartUpdated.mockReset()
  window.addEventListener(CART_UPDATED_EVENT, cartUpdated)
  syncPaymentAction.mockResolvedValue({ state: "waiting" })
})

afterEach(() => {
  window.removeEventListener(CART_UPDATED_EVENT, cartUpdated)
  vi.useRealTimers()
})

describe("PaymentReturn", () => {
  it("aprovado: o indicador de carregamento fala com o leitor de tela", async () => {
    await renderReturn("aprovado")
    expect(screen.getByRole("status")).toHaveTextContent("Confirmando o pagamento…")
    expect(screen.getByText("Confirmando o pagamento…")).toHaveClass("sr-only")
  })

  it("pendente: o texto do PIX basta, sem o aviso de confirmação", async () => {
    await renderReturn("pendente")
    expect(screen.queryByText("Confirmando o pagamento…")).toBeNull()
  })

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
      // O cabeçalho continua montado: sem o aviso, o contador mostra o
      // carrinho que acabou de virar pedido.
      expect(cartUpdated).toHaveBeenCalledTimes(1)
      const calls = syncPaymentAction.mock.calls.length
      await advance(60_000)
      expect(syncPaymentAction).toHaveBeenCalledTimes(calls)
    }
  )

  it.each([
    ["received", RECEBIDO],
    ["no_cart", CONFIRMANDO],
  ])("%s: mostra o texto e para de consultar", async (state, copy) => {
    syncPaymentAction.mockResolvedValue({ state })
    await renderReturn("pendente")

    expect(screen.getByText(copy)).toBeInTheDocument()
    expect(screen.queryByText(TEXTO)).toBeNull()
    await advance(60_000)
    expect(syncPaymentAction).toHaveBeenCalledTimes(1)
  })

  it("aprovado sem cookies: CONFIRMANDO na hora", async () => {
    syncPaymentAction.mockResolvedValue({ state: "no_cart" })
    await renderReturn("aprovado")

    expect(screen.getByText(CONFIRMANDO)).toBeInTheDocument()
  })

  it("pendente + none: não diz que recebeu e oferece o carrinho", async () => {
    syncPaymentAction.mockResolvedValue({ state: "none" })
    await renderReturn("pendente")

    expectNotFound()
    await advance(60_000)
    expect(syncPaymentAction).toHaveBeenCalledTimes(1)
  })

  it("aprovado + none: consulta até 60 s e então diz que não encontrou", async () => {
    syncPaymentAction.mockResolvedValue({ state: "none" })
    await renderReturn("aprovado")

    await advance(59_999)
    expect(screen.queryByText(NAO_ENCONTRADO)).toBeNull()
    expect(screen.queryByText(CONFIRMANDO)).toBeNull()
    expect(syncPaymentAction).toHaveBeenCalledTimes(12)
    await advance(1)
    expectNotFound()
    await advance(60_000)
    expect(syncPaymentAction).toHaveBeenCalledTimes(12)
  })

  it("aprovado: none e depois waiting termina em CONFIRMANDO", async () => {
    syncPaymentAction.mockResolvedValueOnce({ state: "none" })
    await renderReturn("aprovado")
    await advance(60_000)

    expect(screen.getByText(CONFIRMANDO)).toBeInTheDocument()
    expect(screen.queryByText(NAO_ENCONTRADO)).toBeNull()
  })

  it("falha na rede não vira erro: tenta de novo", async () => {
    syncPaymentAction.mockRejectedValueOnce(new Error("Failed to fetch"))
    await renderReturn("pendente")
    await advance(10_000)

    expect(syncPaymentAction).toHaveBeenCalledTimes(2)
    expect(screen.getByText(TEXTO)).toBeInTheDocument()
  })
})
