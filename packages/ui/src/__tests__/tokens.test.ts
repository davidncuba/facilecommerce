import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"
import { renderTheme } from "../../scripts/build-themes"
import { StoreTokens } from "../../tokens/schema"
import yespack from "../../tokens/yespack.json"

const read = (path: string) =>
  readFileSync(new URL(path, import.meta.url), "utf8")

describe("tokens", () => {
  it("yespack.json passa no schema", () => {
    expect(() => StoreTokens.parse(yespack)).not.toThrow()
  })

  it("tema gerado está sincronizado", () => {
    expect(renderTheme(StoreTokens.parse(yespack))).toBe(
      read("../themes/yespack.css")
    )
  })

  it("base.css não tem marca", () => {
    const css = read("../styles/base.css")

    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b/i)
    expect(css).not.toMatch(/Archivo|Inter/)
  })

  it("base.css mapeia todos os tokens semânticos e escalas", () => {
    const css = read("../styles/base.css")
    const { semantic, scales } = StoreTokens.parse(yespack).colors
    const names = [
      ...Object.keys(semantic),
      ...Object.entries(scales).flatMap(([scale, steps]) =>
        Object.keys(steps).map((step) => `${scale}-${step}`)
      ),
    ]

    for (const name of names) {
      expect(css).toContain(`--color-${name}: var(--${name});`)
    }
  })

  it("o verde do logo está na escala", () => {
    const greens = Object.values(yespack.colors.scales.green)

    expect(greens.map((hex) => hex.toUpperCase())).toContain("#12A84B")
  })
})
