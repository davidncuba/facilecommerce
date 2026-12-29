import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"
import { renderTheme } from "../../scripts/build-themes"
import { StoreTokens } from "../../tokens/schema"
import makecub from "../../tokens/makecub.json"
import yespack from "../../tokens/yespack.json"

const read = (path: string) =>
  readFileSync(new URL(path, import.meta.url), "utf8")

describe("tokens", () => {
  it.each([yespack, makecub])("$name.json passa no schema", (json) => {
    expect(() => StoreTokens.parse(json)).not.toThrow()
  })

  it.each([yespack, makecub])("tema $name está sincronizado", (json) => {
    expect(renderTheme(StoreTokens.parse(json))).toBe(
      read(`../themes/${json.name}.css`)
    )
  })

  it("toda marca precisa da escala neutra", () => {
    const { green, blue } = yespack.colors.scales
    const scales = { green, blue }

    expect(() =>
      StoreTokens.parse({ ...yespack, colors: { ...yespack.colors, scales } })
    ).toThrow()
  })

  it("base.css não tem marca", () => {
    const css = read("../styles/base.css")

    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b/i)
    expect(css).not.toMatch(/Archivo|Inter|Outfit|Figtree/)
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

  it("a MakeCub tem as quatro cores exatas nas escalas", () => {
    const { lilac, coral, neutral } = makecub.colors.scales

    expect(Object.values(neutral)).toEqual(
      expect.arrayContaining(["#252B45", "#F7F8FC"])
    )
    expect(Object.values(lilac)).toContain("#B8CBFF")
    expect(Object.values(coral)).toContain("#FF9B80")
  })

  it("escala fora da base vira utilitário no tema", () => {
    expect(read("../themes/makecub.css")).toContain(
      "--color-coral-500: var(--coral-500);"
    )
    expect(read("../themes/yespack.css")).not.toContain("@theme")
  })

  it("o botão principal da MakeCub é coral com texto azul-marinho", () => {
    expect(makecub.colors.semantic.primary).toBe("#FF9B80")
    expect(makecub.colors.semantic["primary-foreground"]).toBe("#252B45")
  })
})
