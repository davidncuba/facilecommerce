import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"

const applyPromotions = vi.fn()
const removeDiscount = vi.fn()
const refresh = vi.fn()

vi.mock("@lib/data/cart", () => ({
  applyPromotions: (...args: unknown[]) => applyPromotions(...args),
  removeDiscount: (...args: unknown[]) => removeDiscount(...args),
}))
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }))

const { default: CouponForm } = await import("../coupon-form")

const WHOLESALE = "cupom não se aplica a itens em atacado"

const submit = (code: string) => {
  fireEvent.change(screen.getByRole("textbox", { name: "Cupom" }), {
    target: { value: code },
  })
  fireEvent.click(screen.getByRole("button", { name: "Aplicar" }))
}

describe("CouponForm", () => {
  beforeEach(() => {
    applyPromotions.mockReset()
    removeDiscount.mockReset()
    refresh.mockReset()
  })

  it("cupom que o carrinho não aplicou mostra o aviso de atacado", async () => {
    applyPromotions.mockResolvedValue({ promotions: [{ code: "PRIMEIRA" }] })
    render(<CouponForm codes={["PRIMEIRA"]} />)

    submit("DEZ")

    expect(await screen.findByText(WHOLESALE)).toBeInTheDocument()
    expect(applyPromotions).toHaveBeenCalledWith(["PRIMEIRA", "DEZ"])
  })

  it("cupom aplicado não mostra o aviso", async () => {
    applyPromotions.mockResolvedValue({ promotions: [{ code: "DEZ" }] })
    render(<CouponForm codes={[]} />)

    submit("dez")

    await waitFor(() => expect(refresh).toHaveBeenCalled())
    expect(applyPromotions).toHaveBeenCalledWith(["dez"])
    expect(screen.queryByText(WHOLESALE)).not.toBeInTheDocument()
  })

  it("remover um cupom chama removeDiscount", async () => {
    removeDiscount.mockResolvedValue(undefined)
    render(<CouponForm codes={["DEZ"]} />)

    fireEvent.click(screen.getByRole("button", { name: "Remover cupom DEZ" }))

    await waitFor(() => expect(removeDiscount).toHaveBeenCalledWith("DEZ"))
  })
})
