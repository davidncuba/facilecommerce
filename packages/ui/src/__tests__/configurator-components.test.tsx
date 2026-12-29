// @vitest-environment jsdom
import { useState } from "react"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest"
import { DimensionLine } from "../components/dimension-line"
import { OptionGroup } from "../components/option-group"
import { SwatchPicker } from "../components/swatch-picker"

// O Radix mede o controle, e o jsdom não tem ResizeObserver.
beforeAll(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  )
})

afterEach(cleanup)

const colours = [
  { value: "navy", label: "Navy", hex: "#111111" },
  { value: "coral", label: "Coral", hex: "#222222", disabled: true },
  { value: "white", label: "White", hex: "#FFFFFF" },
]
const finishes = [
  { value: "standard", label: "Standard" },
  { value: "nfc", label: "With NFC", disabled: true },
  { value: "matte", label: "Matte" },
]

const cases = [
  ["SwatchPicker", SwatchPicker, "Colour", colours],
  ["OptionGroup", OptionGroup, "Finish", finishes],
] as const

describe.each(cases)("%s", (_, Component, label, options) => {
  const setup = () => {
    const onValueChange = vi.fn()

    function Controlled() {
      const [value, setValue] = useState<string>(options[0].value)

      return (
        <Component
          label={label}
          options={options as never}
          value={value}
          onValueChange={(next: string) => {
            onValueChange(next)
            setValue(next)
          }}
        />
      )
    }

    render(<Controlled />)
    return onValueChange
  }

  it("é um grupo com nome e uma opção nomeada por item", () => {
    setup()

    expect(screen.getByRole("radiogroup", { name: label })).toBeTruthy()
    for (const option of options) {
      expect(screen.getByRole("radio", { name: option.label })).toBeTruthy()
    }
    expect(
      screen.getByRole("radio", { name: options[0].label }).getAttribute("aria-checked")
    ).toBe("true")
  })

  it("clique escolhe a opção", () => {
    const onValueChange = setup()

    fireEvent.click(screen.getByRole("radio", { name: options[2].label }))
    expect(onValueChange).toHaveBeenCalledWith(options[2].value)
  })

  it("opção indisponível não é escolhida por clique", () => {
    const onValueChange = setup()

    fireEvent.click(screen.getByRole("radio", { name: options[1].label }))
    expect(onValueChange).not.toHaveBeenCalled()
  })

  it("a seta pula a opção indisponível", async () => {
    const onValueChange = setup()
    const first = screen.getByRole("radio", { name: options[0].label })

    first.focus()
    fireEvent.keyDown(first, { key: "ArrowRight" })
    await waitFor(() =>
      expect(onValueChange).toHaveBeenCalledWith(options[2].value)
    )
    expect(onValueChange).toHaveBeenCalledTimes(1)
  })
})

describe("SwatchPicker", () => {
  const props = { label: "Colour", options: colours, onValueChange: () => {} }

  it("mostra só o nome da cor escolhida, e ele acompanha a seleção", () => {
    const { container, rerender } = render(<SwatchPicker {...props} value="navy" />)

    expect(container.textContent).toBe("Colour: Navy")
    rerender(<SwatchPicker {...props} value="white" />)
    expect(container.textContent).toBe("Colour: White")
  })

  it("sem cor escolhida mostra só o rótulo", () => {
    const { container } = render(<SwatchPicker {...props} value="" />)

    expect(container.textContent).toBe("Colour")
  })

  it("toda amostra tem borda visível", () => {
    const { container } = render(<SwatchPicker {...props} value="navy" />)
    const swatches = container.querySelectorAll('[data-slot="swatch"]')

    expect(swatches).toHaveLength(3)
    for (const swatch of swatches) {
      expect(swatch.classList.contains("border-input")).toBe(true)
    }
  })
})

describe("estados que não dependem só da cor", () => {
  it("cor indisponível leva um risco e não fica desbotada", () => {
    render(
      <SwatchPicker label="Colour" options={colours} value="navy" onValueChange={() => {}} />
    )
    const mark = (name: string) =>
      screen.getByRole("radio", { name }).querySelector('[data-slot="unavailable"]')

    expect(mark("Coral")).toBeTruthy()
    expect(mark("Navy")).toBeNull()
    expect(screen.getByRole("radio", { name: "Coral" }).className).not.toMatch(/opacity/)
  })

  it("alto contraste mantém a amostra e só a escolhida tem anel", () => {
    render(
      <SwatchPicker label="Colour" options={colours} value="navy" onValueChange={() => {}} />
    )
    const navy = screen.getByRole("radio", { name: "Navy" })

    expect(navy.querySelector('[data-slot="swatch"]')!.className).toContain(
      "forced-color-adjust-none"
    )
    // borda transparente fica visível em alto contraste
    expect(navy.className).not.toContain("border-transparent")
    expect(navy.className).toContain("data-[state=checked]:border-2")
  })

  it("alto contraste destaca a opção escolhida com cor do sistema", () => {
    render(
      <OptionGroup label="Finish" options={finishes} value="standard" onValueChange={() => {}} />
    )

    expect(screen.getByRole("radio", { name: "Standard" }).className).toContain(
      "forced-colors:data-[state=checked]:bg-[Highlight]"
    )
  })
})

describe("DimensionLine", () => {
  it("mostra a medida em mm com nome acessível", () => {
    render(<DimensionLine valueMm={78} label="Width" locale="en-GB" />)

    const line = screen.getByRole("img", { name: "Width: 78 mm" })
    expect(line.textContent!.replace(/\s/g, " ")).toBe("78 mm")
  })

  it("usa a vírgula decimal em pt-BR", () => {
    render(<DimensionLine valueMm={78.5} label="Largura" />)

    expect(screen.getByRole("img", { name: "Largura: 78,5 mm" })).toBeTruthy()
  })
})
