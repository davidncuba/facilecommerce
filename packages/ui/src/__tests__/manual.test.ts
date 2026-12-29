import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"
import { renderBody } from "../../scripts/build-manual"
import { StoreTokens } from "../../tokens/schema"
import yespack from "../../tokens/yespack.json"
import { contrastRatio } from "../lib/contrast"

const repoFile = (path: string) =>
  readFileSync(new URL(`../../../../${path}`, import.meta.url), "utf8")

const { colors, contrastPairs } = StoreTokens.parse(yespack)
const html = repoFile("docs/brand/yespack/manual.html")

describe("manual da marca", () => {
  it.each([
    "logo",
    "cores",
    "contraste",
    "tipografia",
    "espacamento",
    "componentes",
    "atacado",
    "fotos",
    "tom-de-voz",
    "exemplo",
  ])("tem a seção %s", (id) => {
    expect(html).toContain(`<section id="${id}"`)
  })

  it("mostra o hex de toda cor semântica", () => {
    for (const hex of Object.values(colors.semantic)) {
      expect(html).toContain(`>${hex}<`)
    }
  })

  it("é autocontido", () => {
    expect(html).not.toMatch(/<link\b/i)
    expect(html).not.toMatch(/<script[^>]+src=/i)
    expect(html).not.toMatch(/(src|srcset)="(?!data:)/i)
    expect(html).not.toMatch(/url\(\s*["']?(https?:)?\/\//i)
    expect(html).not.toMatch(/@import/)
  })

  it("embute Archivo e Inter", () => {
    for (const family of ["Archivo", "Inter"]) {
      expect(html).toContain(
        `@font-face{font-family:"${family}";src:url(data:font/woff2;base64,`
      )
    }
  })

  it("mostra a razão de cada par de contraste com 2 casas", () => {
    for (const { fg, bg, kind } of contrastPairs) {
      const ratio = contrastRatio(colors.semantic[fg], colors.semantic[bg])
      const row = html.match(
        new RegExp(`<tr data-pair="${fg}/${bg}/${kind}">.*?</tr>`)
      )?.[0]

      expect(row).toContain(`>${ratio.toFixed(2).replace(".", ",")}:1<`)
    }
  })

  it("está sincronizado com as seções e os componentes", () => {
    expect(html).toContain(renderBody())
  })

  it("o README não cita cor fora dos tokens", () => {
    const known = new Set(
      [
        ...Object.values(colors.semantic),
        ...Object.values(colors.scales).flatMap((s) => Object.values(s)),
      ].map((hex) => hex.toUpperCase())
    )
    const cited = repoFile("docs/brand/yespack/README.md").match(/#[0-9a-f]{6}\b/gi)

    expect(cited?.length).toBeGreaterThan(0)
    for (const hex of cited!) {
      expect(known).toContain(hex.toUpperCase())
    }
  })
})
