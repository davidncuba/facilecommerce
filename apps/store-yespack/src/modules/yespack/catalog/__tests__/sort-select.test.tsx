import { fireEvent, render, screen } from "@testing-library/react"
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest"

const push = vi.fn()
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }))

const { default: SortSelect } = await import("../sort-select")
const { EMPTY } = await import("./fixtures")

const open = () =>
  fireEvent.keyDown(screen.getByRole("combobox", { name: "Ordenar por" }), {
    key: "Enter",
  })

describe("SortSelect", () => {
  beforeAll(() => {
    // O Select do Radix usa APIs que o jsdom não tem.
    Element.prototype.scrollIntoView = () => {}
    Element.prototype.hasPointerCapture = () => false
    Element.prototype.releasePointerCapture = () => {}
  })

  beforeEach(() => {
    push.mockReset()
  })

  it("sem busca não oferece Relevância", () => {
    render(<SortSelect basePath="/produtos" filters={EMPTY} />)

    expect(screen.getByRole("combobox")).toHaveTextContent("Novidades")
    open()

    expect(
      screen.queryByRole("option", { name: "Relevância" })
    ).not.toBeInTheDocument()
    expect(
      screen.getByRole("option", { name: "Menor preço" })
    ).toBeInTheDocument()
  })

  it("com busca oferece Relevância", () => {
    render(
      <SortSelect
        basePath="/produtos"
        filters={{ ...EMPTY, q: "ovo", ordem: "relevancia" }}
      />
    )

    expect(screen.getByRole("combobox")).toHaveTextContent("Relevância")
    open()
    expect(
      screen.getByRole("option", { name: "Relevância" })
    ).toBeInTheDocument()
  })

  it("escolher uma ordem navega mantendo os filtros", () => {
    render(
      <SortSelect
        basePath="/produtos"
        filters={{ ...EMPTY, material: ["kraft"], page: 2 }}
      />
    )

    open()
    fireEvent.click(screen.getByRole("option", { name: "Menor preço" }))

    expect(push).toHaveBeenCalledWith(
      "/produtos?material=kraft&ordem=menor-preco",
      { scroll: false }
    )
  })
})
