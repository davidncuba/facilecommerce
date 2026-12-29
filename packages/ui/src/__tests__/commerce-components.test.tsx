// @vitest-environment jsdom
import { useState } from "react"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { Price } from "../components/price"
import { ProductCard } from "../components/product-card"
import { QuantitySelector } from "../components/quantity-selector"
import { WholesaleProgress } from "../components/wholesale-progress"
import { WholesaleTierTable } from "../components/wholesale-tier-table"
import type { WholesaleTier } from "../lib/wholesale"

afterEach(cleanup)

const tiers: WholesaleTier[] = [
  { minQuantity: 50, maxQuantity: 99, unitAmount: 2.1 },
  { minQuantity: 1, maxQuantity: 49, unitAmount: 2.5 },
  { minQuantity: 100, maxQuantity: null, unitAmount: 1.9 },
]

const text = (element: Element) => element.textContent!.replace(/\s/g, " ")

describe("QuantitySelector", () => {
  const setup = (value = 10) => {
    const onChange = vi.fn()
    render(
      <QuantitySelector value={value} min={10} step={5} onChange={onChange} />
    )
    return {
      onChange,
      input: screen.getByRole<HTMLInputElement>("textbox", {
        name: "Quantidade",
      }),
      minus: screen.getByRole<HTMLButtonElement>("button", {
        name: "Diminuir quantidade",
      }),
      plus: screen.getByRole<HTMLButtonElement>("button", {
        name: "Aumentar quantidade",
      }),
    }
  }

  it("+ soma um passo", () => {
    const { plus, onChange } = setup()
    fireEvent.click(plus)

    expect(onChange).toHaveBeenCalledWith(15)
  })

  it("− fica desabilitado no minimo", () => {
    const { minus, onChange } = setup()
    fireEvent.click(minus)

    expect(minus.disabled).toBe(true)
    expect(onChange).not.toHaveBeenCalled()
  })

  it("− subtrai um passo acima do minimo", () => {
    const { minus, onChange } = setup(20)
    fireEvent.click(minus)

    expect(onChange).toHaveBeenCalledWith(15)
  })

  it.each([
    ["12", 15],
    ["", 10],
    ["abc", 10],
    ["-3", 10],
    ["12,4", 15],
  ])("digitar %j e sair do campo resulta em %i", (typed, expected) => {
    const { input, onChange } = setup(20)
    fireEvent.change(input, { target: { value: typed } })
    expect(onChange).not.toHaveBeenCalled()
    fireEvent.blur(input)

    expect(onChange).toHaveBeenCalledWith(expected)
  })

  it("digitar 12 a partir de 10 chama onChange(15)", () => {
    const { input, onChange } = setup()
    fireEvent.change(input, { target: { value: "12" } })
    fireEvent.blur(input)

    expect(onChange).toHaveBeenCalledWith(15)
  })

  it("Enter confirma sem enviar o formulario", () => {
    const { input, onChange } = setup()
    fireEvent.change(input, { target: { value: "22" } })
    const notPrevented = fireEvent.keyDown(input, { key: "Enter" })

    expect(notPrevented).toBe(false)
    expect(onChange).toHaveBeenCalledWith(25)
  })

  it("corrige um valor invalido vindo de fora", () => {
    const Wrapper = () => {
      const [value, setValue] = useState(12)
      return (
        <>
          <QuantitySelector value={value} min={10} step={5} onChange={setValue} />
          <output>{value}</output>
        </>
      )
    }
    render(<Wrapper />)

    expect(screen.getByRole("status").textContent).toBe("15")
    expect(screen.getByRole<HTMLInputElement>("textbox").value).toBe("15")
  })
})

describe("QuantitySelector com teto e pendente", () => {
  const setup = (props: {
    value: number
    max?: number | null
    pending?: boolean
  }) => {
    const onChange = vi.fn()
    const { container } = render(
      <QuantitySelector min={10} step={5} onChange={onChange} {...props} />
    )
    return {
      onChange,
      root: container.firstElementChild!,
      input: screen.getByRole<HTMLInputElement>("textbox", {
        name: "Quantidade",
      }),
      minus: screen.getByRole<HTMLButtonElement>("button", {
        name: "Diminuir quantidade",
      }),
      plus: screen.getByRole<HTMLButtonElement>("button", {
        name: "Aumentar quantidade",
      }),
    }
  }

  it("+ fica desabilitado no teto", () => {
    const { plus } = setup({ value: 95, max: 95 })

    expect(plus.disabled).toBe(true)
  })

  it.each([95, 97])("digitar 200 com max %i resulta em 95", (max) => {
    const { input, onChange } = setup({ value: 20, max })
    fireEvent.change(input, { target: { value: "200" } })
    fireEvent.blur(input)

    expect(onChange).toHaveBeenCalledWith(95)
  })

  it("max null nao limita", () => {
    const { plus, onChange } = setup({ value: 95, max: null })
    fireEvent.click(plus)

    expect(onChange).toHaveBeenCalledWith(100)
  })

  it("valor de fora acima do teto nao e ajustado sozinho", () => {
    const { input, minus, plus, onChange } = setup({ value: 120, max: 95 })

    expect(onChange).not.toHaveBeenCalled()
    expect(input.value).toBe("120")
    expect(plus.disabled).toBe(true)
    fireEvent.click(minus)
    expect(onChange).toHaveBeenCalledWith(95)
  })

  it("pending desliga tudo e ignora cliques", () => {
    const { root, input, minus, plus, onChange } = setup({
      value: 20,
      pending: true,
    })
    fireEvent.click(plus)
    fireEvent.click(plus)
    fireEvent.click(minus)
    fireEvent.keyDown(input, { key: "Enter" })

    expect([minus.disabled, plus.disabled, input.disabled]).toEqual([
      true,
      true,
      true,
    ])
    expect(root.getAttribute("aria-busy")).toBe("true")
    expect(onChange).not.toHaveBeenCalled()
  })

  it("so corrige o valor de fora depois que pending termina", () => {
    const onChange = vi.fn()
    const props = { value: 12, min: 10, step: 5, onChange }
    const { rerender } = render(<QuantitySelector {...props} pending />)
    expect(onChange).not.toHaveBeenCalled()
    rerender(<QuantitySelector {...props} />)

    expect(onChange).toHaveBeenCalledWith(15)
  })
})

describe("Price", () => {
  const props = { currencyCode: "brl", locale: "pt-BR" }

  it.each([2.5, 3])("atacado %d nao aparece", (wholesaleAmount) => {
    const { container } = render(
      <Price {...props} amount={2.5} wholesaleAmount={wholesaleAmount} />
    )

    expect(text(container)).not.toContain("Atacado")
  })

  it("mostra atacado menor com os tokens wholesale", () => {
    render(<Price {...props} amount={2.5} wholesaleAmount={2.1} />)
    const wholesale = screen.getByText(/Atacado/)

    expect(text(wholesale)).toContain("R$ 2,10")
    expect(wholesale.className).toContain("text-wholesale")
  })

  it("risca o preco anterior maior", () => {
    const { container } = render(
      <Price {...props} amount={2.5} compareAtAmount={3} />
    )

    expect(text(container.querySelector("s")!)).toBe("R$ 3,00")
  })

  it("nao risca preco anterior igual", () => {
    const { container } = render(
      <Price {...props} amount={2.5} compareAtAmount={2.5} />
    )

    expect(container.querySelector("s")).toBeNull()
  })
})

describe("WholesaleProgress", () => {
  it.each([
    [30, "Faltam 20 caixas para o preço de atacado (R$ 2,10 cada)"],
    [49, "Falta 1 caixa para o preço de atacado (R$ 2,10 cada)"],
    [50, "Faltam 50 caixas para o preço de atacado (R$ 1,90 cada)"],
    [100, "Você já está no melhor preço de atacado"],
  ])("qtd %i", (quantity, expected) => {
    const { container } = render(
      <WholesaleProgress tiers={tiers} quantity={quantity} />
    )

    expect(text(container)).toBe(expected)
  })

  it.each([
    ["sem faixas", []],
    ["so preco de varejo", [{ minQuantity: 1, maxQuantity: null, unitAmount: 2 }]],
  ])("%s nao mostra nada", (_, list) => {
    const { container } = render(
      <WholesaleProgress tiers={list} quantity={5} />
    )

    expect(container.textContent).toBe("")
  })

  it.each([
    [
      "duas faixas",
      [
        { minQuantity: 1, maxQuantity: 49, unitAmount: 2 },
        { minQuantity: 50, maxQuantity: null, unitAmount: 2 },
      ],
    ],
    ["uma faixa", [{ minQuantity: 50, maxQuantity: null, unitAmount: 2 }]],
  ])("%s de preco igual nao renderiza nada", (_, list) => {
    for (const quantity of [5, 60]) {
      const { container } = render(
        <WholesaleProgress tiers={list} quantity={quantity} />
      )

      expect(container.innerHTML).toBe("")
      cleanup()
    }
  })

  it("ignora faixa seguinte que nao e mais barata", () => {
    const { container } = render(
      <WholesaleProgress
        tiers={[
          { minQuantity: 1, maxQuantity: 49, unitAmount: 2 },
          { minQuantity: 50, maxQuantity: null, unitAmount: 2 },
        ]}
        quantity={5}
      />
    )

    expect(container.textContent).not.toContain("Falta")
  })
})

describe("fonte dos precos", () => {
  const expectHeading = (price: string) => {
    const element = screen.getByText(
      (_, node) => node?.tagName === "SPAN" && text(node) === price
    )
    expect(element.className.split(" ")).toContain("font-heading")
  }

  it("WholesaleProgress", () => {
    render(<WholesaleProgress tiers={tiers} quantity={30} />)

    expectHeading("R$ 2,10")
  })

  it("ProductCard no atacado", () => {
    render(
      <ProductCard
        href="/c"
        title="Caixa"
        imageAlt="Caixa"
        price={2.5}
        wholesaleFromAmount={1.9}
      />
    )

    expectHeading("R$ 1,90")
  })
})

describe("WholesaleTierTable", () => {
  const props = { tiers, currencyCode: "brl", locale: "pt-BR" }

  it("ordena as faixas e marca a ativa", () => {
    render(<WholesaleTierTable {...props} activeQuantity={50} />)
    const rows = screen.getAllByRole("row").slice(1)

    expect(rows.map(text)).toEqual([
      "1 a 49R$ 2,50",
      "50 a 99R$ 2,10",
      "100 ou maisR$ 1,90",
    ])
    expect(rows.map((row) => row.getAttribute("aria-current"))).toEqual([
      null,
      "true",
      null,
    ])
  })

  it("sem quantidade nao marca nenhuma", () => {
    const { container } = render(<WholesaleTierTable {...props} />)

    expect(container.querySelector("[aria-current]")).toBeNull()
  })
})

describe("ProductCard", () => {
  const props = { href: "/produtos/caixa", imageAlt: "Caixa", price: 2.5 }

  it("sem imagem mostra o placeholder e corta o titulo longo", () => {
    const title = "a".repeat(200)
    render(<ProductCard {...props} title={title} />)

    expect(screen.getByTestId("product-card-placeholder")).toBeTruthy()
    expect(screen.queryByRole("img")).toBeNull()
    expect(screen.getByText(title).className).toContain("line-clamp-2")
    expect(screen.getByRole("link").getAttribute("href")).toBe(props.href)
  })

  it("com imagem usa o alt e nao mostra placeholder", () => {
    render(<ProductCard {...props} title="Caixa" imageUrl="/caixa.jpg" />)

    expect(screen.getByRole("img").getAttribute("alt")).toBe("Caixa")
    expect(screen.queryByTestId("product-card-placeholder")).toBeNull()
  })

  it("mostra o atacado a partir da quantidade", () => {
    const { container } = render(
      <ProductCard
        {...props}
        title="Caixa"
        wholesaleFromAmount={1.9}
        wholesaleFromQuantity={100}
      />
    )

    expect(text(container)).toContain("Atacado a partir de 100 caixas: R$ 1,90")
  })

  it("esconde atacado que nao e mais barato", () => {
    const { container } = render(
      <ProductCard {...props} title="Caixa" wholesaleFromAmount={2.5} />
    )

    expect(text(container)).not.toContain("Atacado")
  })

  it("usa o linkComponent com href", () => {
    const Link = (props: React.ComponentProps<"a">) => (
      <a {...props} data-testid="custom-link" />
    )
    render(<ProductCard {...props} title="Caixa" linkComponent={Link} />)

    expect(screen.getByTestId("custom-link").getAttribute("href")).toBe(
      props.href
    )
  })

  it("usa o imageComponent", () => {
    const Image = (props: React.ComponentProps<"img">) => (
      <img {...props} data-testid="custom-image" />
    )
    render(
      <ProductCard
        {...props}
        title="Caixa"
        imageUrl="/caixa.jpg"
        imageComponent={Image}
      />
    )

    expect(screen.getByTestId("custom-image").getAttribute("src")).toBe(
      "/caixa.jpg"
    )
  })

  it("imagem que falha mostra o placeholder ate a url mudar", () => {
    const card = (imageUrl: string) => (
      <ProductCard {...props} title="Caixa" imageUrl={imageUrl} />
    )
    const { rerender } = render(card("/quebrada.jpg"))
    fireEvent.error(screen.getByRole("img"))

    expect(screen.getByTestId("product-card-placeholder")).toBeTruthy()
    expect(screen.queryByRole("img")).toBeNull()

    rerender(card("/outra.jpg"))
    expect(screen.getByRole("img").getAttribute("src")).toBe("/outra.jpg")
  })

  it("esgotado mostra o selo e esconde o atacado", () => {
    const { container } = render(
      <ProductCard
        {...props}
        title="Caixa"
        soldOut
        wholesaleFromAmount={1.9}
        wholesaleFromQuantity={100}
      />
    )

    expect(screen.getByText("Esgotado").getAttribute("data-slot")).toBe("badge")
    expect(text(container).toLowerCase()).not.toContain("atacado a partir de")
  })
})
