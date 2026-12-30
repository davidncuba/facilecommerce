import { render, screen } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"

const syncPaymentAction = vi.fn()

vi.mock("@modules/yespack/checkout/actions", () => ({
  syncPaymentAction: () => syncPaymentAction(),
}))
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  useRouter: () => ({ replace: vi.fn() }),
}))

const { default: Retorno, metadata } = await import("../checkout/retorno/page")

const page = (resultado?: string) =>
  Retorno({ searchParams: Promise.resolve({ resultado }) })

beforeEach(() => {
  syncPaymentAction.mockReset()
})

describe("/checkout/retorno", () => {
  it("falha volta ao carrinho com o erro de pagamento", async () => {
    await expect(page("falha")).rejects.toMatchObject({
      digest: expect.stringContaining(";/carrinho?error=payment_failed;"),
    })
    expect(syncPaymentAction).not.toHaveBeenCalled()
  })

  it("pendente mostra que aguarda o pagamento", async () => {
    syncPaymentAction.mockResolvedValue({ state: "waiting" })
    render(await page("pendente"))

    expect(
      screen.getByRole("heading", { name: "Aguardando pagamento" })
    ).toBeInTheDocument()
  })

  it("retorno without cart shows confirming copy", async () => {
    syncPaymentAction.mockResolvedValue({ state: "no_cart" })
    render(await page("aprovado"))

    expect(
      await screen.findByText(/Pagamento recebido, estamos confirmando/)
    ).toBeInTheDocument()
    expect(screen.queryByRole("alert")).toBeNull()
  })

  it("não é indexada", () => {
    expect(metadata.robots).toEqual({ index: false, follow: false })
  })
})
