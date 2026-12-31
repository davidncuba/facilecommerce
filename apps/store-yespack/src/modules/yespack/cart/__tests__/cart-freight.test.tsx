import { act, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const retrieveFreight = vi.fn()
const setCartPostalCodeAction = vi.fn()
const saveShippingAction = vi.fn()
const refresh = vi.fn()

vi.mock("@lib/data/freight", () => ({
  retrieveFreight: (...args: unknown[]) => retrieveFreight(...args),
  setCartPostalCodeAction: (...args: unknown[]) =>
    setCartPostalCodeAction(...args),
}))
vi.mock("@modules/yespack/checkout/actions", () => ({
  saveShippingAction: (...args: unknown[]) => saveShippingAction(...args),
}))
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }))

const { default: CartFreight } = await import("../cart-freight")
const { clearLinePending, markLinePending } = await import(
  "@lib/yespack/cart-pending"
)

const OPTION = {
  shippingOptionId: "so_1",
  name: "Correios PAC",
  carrier: "Correios",
  amount: 25,
  realAmount: 25,
  free: false,
  totalDays: 12,
}

const text = () => document.body.textContent?.replace(/\s/g, " ") ?? ""

const calculate = (cep: string) => {
  fireEvent.change(screen.getByRole("textbox", { name: "CEP" }), {
    target: { value: cep },
  })
  fireEvent.click(screen.getByRole("button", { name: "Calcular" }))
}

const view = (props: Partial<Parameters<typeof CartFreight>[0]> = {}) =>
  render(<CartFreight cartId="cart_1" initialCep="" {...props} />)

describe("CartFreight", () => {
  beforeEach(() => {
    for (const mock of [
      retrieveFreight,
      setCartPostalCodeAction,
      saveShippingAction,
      refresh,
    ]) {
      mock.mockReset()
    }
    setCartPostalCodeAction.mockResolvedValue({ ok: true })
    retrieveFreight.mockResolvedValue({ status: "ok", options: [OPTION] })
  })

  afterEach(() => {
    act(() => clearLinePending("line_1"))
  })

  it("enquanto a quantidade não foi salva, esconde as opções e mostra o spinner", async () => {
    view({ initialCep: "01310100" })
    await screen.findByText("Chega em até 12 dias úteis")

    act(() => markLinePending("line_1"))

    expect(screen.getByRole("status")).toHaveTextContent(
      "Recalculando o frete…"
    )
    expect(screen.queryByText("Chega em até 12 dias úteis")).toBeNull()
    expect(screen.queryByRole("radio")).toBeNull()
  })

  it("enquanto cota, mostra o spinner com Calculando o frete…", async () => {
    retrieveFreight.mockReturnValue(new Promise(() => {}))
    view({ initialCep: "01310100" })

    const status = await screen.findByRole("status")
    expect(status).toHaveTextContent("Calculando o frete…")
    expect(status.querySelector("svg.animate-spin")).not.toBeNull()
  })

  it("sem CEP no carrinho, não chama o frete", () => {
    view()

    expect(retrieveFreight).not.toHaveBeenCalled()
  })

  it("CEP válido grava no carrinho e lista as opções", async () => {
    view()

    calculate("01310-100")

    expect(
      await screen.findByText("Chega em até 12 dias úteis")
    ).toBeInTheDocument()
    expect(setCartPostalCodeAction).toHaveBeenCalledWith("01310-100")
    expect(retrieveFreight).toHaveBeenCalledWith("cart_1")
    expect(text()).toContain("Correios PAC — R$ 25,00")
    expect(refresh).toHaveBeenCalled()
  })

  it("o CEP que volta do servidor depois de salvo não cota de novo", async () => {
    const { rerender } = view()
    calculate("01310100")
    await screen.findByText("Chega em até 12 dias úteis")

    rerender(<CartFreight cartId="cart_1" initialCep="01310100" />)

    expect(retrieveFreight).toHaveBeenCalledTimes(1)
  })

  it("com CEP no carrinho, já abre com as opções", async () => {
    view({ initialCep: "01310100" })

    expect(
      await screen.findByText("Chega em até 12 dias úteis")
    ).toBeInTheDocument()
    expect(screen.getByRole("textbox", { name: "CEP" })).toHaveValue("01310100")
    expect(screen.getByRole("radio")).not.toBeChecked()
  })

  it("opção grátis mostra Frete grátis e R$ 0,00", async () => {
    retrieveFreight.mockResolvedValue({
      status: "ok",
      options: [{ ...OPTION, amount: 0, free: true }],
    })
    view({ initialCep: "01310100" })

    expect(await screen.findByText("Frete grátis")).toBeInTheDocument()
    expect(text()).toContain("R$ 0,00")
  })

  it("fora do ar: texto exato e Tentar de novo recarrega", async () => {
    retrieveFreight.mockResolvedValueOnce({ status: "unavailable", options: [] })
    view({ initialCep: "01310100" })

    expect(
      await screen.findByText(
        "Não conseguimos calcular o frete agora. Tente de novo em alguns minutos."
      )
    ).toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }))

    expect(
      await screen.findByText("Chega em até 12 dias úteis")
    ).toBeInTheDocument()
    expect(retrieveFreight).toHaveBeenCalledTimes(2)
  })

  it("limite de consultas: mensagem própria e Tentar de novo", async () => {
    retrieveFreight.mockResolvedValueOnce({
      status: "rate_limited",
      options: [],
    })
    view({ initialCep: "01310100" })

    expect(await screen.findByText("Muitas consultas de frete. Aguarde alguns minutos e tente de novo.")).toBeInTheDocument()
    expect(text()).not.toContain("Não conseguimos calcular")
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }))

    expect(
      await screen.findByText("Chega em até 12 dias úteis")
    ).toBeInTheDocument()
  })

  it.each([
    [
      "no_service",
      "Não encontramos opção de entrega para este pedido. Fale conosco para combinar o frete.",
    ],
    [
      "missing_data",
      "Não conseguimos calcular o frete de um dos produtos. Fale conosco para combinar o frete.",
    ],
  ])("%s: texto exato, sem botão de tentar", async (status, message) => {
    retrieveFreight.mockResolvedValue({ status, options: [] })
    view({ initialCep: "01310100" })

    expect(await screen.findByText(message)).toBeInTheDocument()
    expect(
      screen.queryByRole("button", { name: "Tentar de novo" })
    ).toBeNull()
  })

  it("CEP recusado mostra a mensagem e não chama o frete", async () => {
    setCartPostalCodeAction.mockResolvedValue({
      ok: false,
      message: "Informe o CEP com 8 dígitos.",
    })
    view()

    calculate("123")

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Informe o CEP com 8 dígitos."
    )
    expect(retrieveFreight).not.toHaveBeenCalled()
  })

  it("escolher uma opção grava o frete e atualiza os totais", async () => {
    saveShippingAction.mockResolvedValue({ ok: true })
    view({ initialCep: "01310100" })

    fireEvent.click(await screen.findByRole("radio"))

    await waitFor(() => expect(refresh).toHaveBeenCalled())
    expect(saveShippingAction).toHaveBeenCalledWith("so_1")
    expect(screen.getByRole("radio")).toBeChecked()
  })

  it("a opção já no carrinho vem marcada; com outro preço, não", async () => {
    const { unmount } = view({
      initialCep: "01310100",
      selected: { id: "so_1", amount: 25 },
    })
    expect(await screen.findByRole("radio")).toBeChecked()
    unmount()

    view({ initialCep: "01310100", selected: { id: "so_1", amount: 18 } })
    expect(await screen.findByRole("radio")).not.toBeChecked()
  })
})
