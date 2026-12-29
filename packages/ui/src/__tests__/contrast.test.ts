import { describe, expect, it } from "vitest"
import { StoreTokens } from "../../tokens/schema"
import makecub from "../../tokens/makecub.json"
import yespack from "../../tokens/yespack.json"
import { contrastRatio } from "../lib/contrast"

describe("contrastRatio", () => {
  it("segue a fórmula de luminância relativa da WCAG 2.x", () => {
    expect(Math.abs(contrastRatio("#FFFFFF", "#000000") - 21)).toBeLessThan(0.01)
    expect(Math.abs(contrastRatio("#777777", "#FFFFFF") - 4.48)).toBeLessThan(
      0.01
    )
  })
})

describe.each([yespack, makecub])("contraste dos tokens: $name", (json) => {
  const { colors, contrastPairs } = StoreTokens.parse(json)

  it.each(contrastPairs)("$fg sobre $bg ($kind)", ({ fg, bg, kind }) => {
    const minimum = kind === "text" ? 4.5 : 3

    expect(
      contrastRatio(colors.semantic[fg], colors.semantic[bg])
    ).toBeGreaterThanOrEqual(minimum)
  })

  it("cobre os pares obrigatórios", () => {
    const declared = contrastPairs.map(({ fg, bg }) => `${fg}/${bg}`)

    expect(declared).toEqual(
      expect.arrayContaining([
        "primary-foreground/primary",
        "foreground/background",
        "muted-foreground/background",
        "muted-foreground/muted",
        "wholesale-foreground/wholesale",
        "wholesale/wholesale-muted",
        "destructive-foreground/destructive",
        "ring/background",
      ])
    )
    expect(contrastPairs).toContainEqual({
      fg: "ring",
      bg: "background",
      kind: "graphic",
    })
  })
})
