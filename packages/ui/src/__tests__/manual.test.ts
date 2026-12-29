import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"
import { renderBody } from "../../scripts/build-manual"
import { StoreTokens } from "../../tokens/schema"
import makecub from "../../tokens/makecub.json"
import yespack from "../../tokens/yespack.json"
import { contrastRatio } from "../lib/contrast"

const repoFile = (path: string) =>
  readFileSync(new URL(`../../../../${path}`, import.meta.url), "utf8")

const manuals = [
  {
    brand: "yespack",
    json: yespack,
    decimal: ",",
    sections: [
      "logo", "cores", "contraste", "tipografia", "espacamento", "componentes",
      "atacado", "fotos", "tom-de-voz", "exemplo",
    ],
  },
  {
    brand: "makecub",
    json: makecub,
    decimal: ".",
    sections: [
      "logo", "colours", "contrast", "typography", "spacing", "icons",
      "components", "bulk-pricing", "photography", "tone-of-voice", "example",
    ],
  },
] as const

describe.each(manuals)("manual da marca $brand", ({ brand, json, decimal, sections }) => {
  const { colors, contrastPairs, fonts } = StoreTokens.parse(json)
  const html = repoFile(`docs/brand/${brand}/manual.html`)

  it.each(sections)("tem a seção %s", (id) => {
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

  it("embute as fontes da marca", () => {
    for (const family of Object.values(fonts)) {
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

      expect(row).toContain(`>${ratio.toFixed(2).replace(".", decimal)}:1<`)
    }
  })

  it("está sincronizado com as seções e os componentes", () => {
    // toBe evita que o vitest imprima o manual inteiro numa falha
    expect(html.includes(renderBody(brand))).toBe(true)
  })

  it("o README não cita cor fora dos tokens", () => {
    const known = new Set(
      [
        ...Object.values(colors.semantic),
        ...Object.values(colors.scales).flatMap((s) => Object.values(s)),
      ].map((hex) => hex.toUpperCase())
    )
    const cited = repoFile(`docs/brand/${brand}/README.md`).match(/#[0-9a-f]{6}\b/gi)

    expect(cited?.length).toBeGreaterThan(0)
    for (const hex of cited!) {
      expect(known).toContain(hex.toUpperCase())
    }
  })
})

describe("idioma do manual da MakeCub", () => {
  it("está em inglês britânico, sem português nem a outra marca", () => {
    const body = renderBody("makecub").replace(/data:[^"]+/g, "")

    expect(repoFile("docs/brand/makecub/manual.html")).toContain('<html lang="en-GB">')
    expect(
      body.match(/[ãõçáéíóúâêô]|Atacado|FICTÍCIO|Yespack|caixa|Quantidade|R\$/gi)
    ).toBeNull()
    expect(body).toContain("[SAMPLE]")
  })

  it("explica que nomes diferentes não somam no desconto", () => {
    expect(renderBody("makecub")).toContain(
      "Bulk prices apply to identical items. Different names or designs are counted separately."
    )
  })

  it("mostra Sold out no mesmo selo que o card usa", () => {
    const badges = renderBody("makecub").match(
      /<span[^>]*data-slot="badge"[^>]*>Sold out<\/span>/g
    )!

    expect(new Set(badges).size).toBe(1)
  })
})
