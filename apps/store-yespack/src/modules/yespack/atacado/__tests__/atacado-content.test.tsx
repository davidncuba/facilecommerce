import { render, screen } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"

const getStoreTiers = vi.fn()

vi.mock("server-only", () => ({}))
vi.mock("@lib/yespack/wholesale", () => ({
  getStoreTiers: () => getStoreTiers(),
}))
vi.mock("@modules/yespack/home/load-home", () => ({
  loadSavingsExample: vi.fn(),
}))

const { default: AtacadoContent } = await import("../atacado-content")
const { generateMetadata } = await import("../../../../app/(loja)/atacado/page")

const tiers = [
  { minQuantity: 50, maxQuantity: 199, discountPercent: 10 },
  { minQuantity: 200, maxQuantity: null, discountPercent: 18 },
]

const quoteButton = () => screen.getByRole("link", { name: "Pedir orçamento" })

describe("AtacadoContent", () => {
  it("com faixas, mostra percentuais, aviso, exemplo e condições", () => {
    render(
      <AtacadoContent
        tiers={tiers}
        example={{ quantity: 50, baseAmount: 2.5, tierAmount: 2.25 }}
      />
    )

    expect(screen.getByText(/10% de desconto/)).toBeInTheDocument()
    expect(screen.getByText(/18% de desconto/)).toBeInTheDocument()
    expect(screen.getByText(/pode variar por produto/)).toBeInTheDocument()
    expect(screen.getByTestId("wholesale-example")).toHaveTextContent(
      /economia de R\$\s12,50/
    )
    expect(
      screen.getByText("Atacado e promoção não se somam: vale o menor preço.")
    ).toBeInTheDocument()
    expect(
      screen.getByText("Cupons não se aplicam a itens em atacado.")
    ).toBeInTheDocument()
    expect(screen.getByText(/mínimo e .*múltiplo/i)).toBeInTheDocument()
    expect(screen.getByText(/preço .*por caixa/i)).toBeInTheDocument()
    expect(quoteButton()).toHaveAttribute("href", "/personalizadas")
  })

  it("sem faixas, diz que não há condições e mostra só o botão de orçamento", () => {
    render(<AtacadoContent tiers={[]} example={null} />)

    expect(
      screen.getByText("No momento não há condições de atacado.")
    ).toBeInTheDocument()
    expect(screen.queryByText(/de desconto/)).not.toBeInTheDocument()
    expect(screen.queryByText(/Cupons/)).not.toBeInTheDocument()
    expect(screen.getAllByRole("link")).toHaveLength(1)
    expect(quoteButton()).toHaveAttribute("href", "/personalizadas")
  })
})

describe("metadata de /atacado", () => {
  // Com chaves: o que o beforeEach devolve vira teardown no vitest.
  beforeEach(() => {
    getStoreTiers.mockReset()
  })

  it("fala de atacado com a flag ligada", async () => {
    getStoreTiers.mockResolvedValue(tiers)

    const { title, description } = await generateMetadata()
    expect(title).toMatch(/atacado/i)
    expect(description).toMatch(/atacado/i)
  })

  it("não fala de atacado com a flag desligada", async () => {
    getStoreTiers.mockResolvedValue([])

    const { title, description } = await generateMetadata()
    expect(`${title} ${description}`).not.toMatch(/atacado/i)
  })

  it("se a API falhar, trata como flag desligada", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    getStoreTiers.mockRejectedValue(new Error("fora do ar"))

    const { title } = await generateMetadata()
    expect(title).not.toMatch(/atacado/i)
  })
})
