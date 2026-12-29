import { existsSync, readFileSync, statSync } from "node:fs"
import sharp from "sharp"
import { describe, expect, it } from "vitest"
import yespack from "../../tokens/yespack.json"

const repo = new URL("../../../../", import.meta.url)
const logoDir = new URL("docs/brand/yespack/logo/", repo)
const appDir = new URL("apps/store-yespack/", repo)

const svgs = [
  "yespack-horizontal.svg",
  "yespack-horizontal-slogan.svg",
  "yespack-icone.svg",
  "yespack-mono-escuro.svg",
  "yespack-mono-branco.svg",
]

const tokenColors = new Set(
  Object.values(yespack.colors.scales)
    .flatMap((steps) => Object.values(steps))
    .concat(Object.values(yespack.colors.semantic))
    .map((hex) => hex.toUpperCase())
)

const readSvg = (name: string) => readFileSync(new URL(name, logoDir), "utf8")

const colorsIn = (svg: string) =>
  [...svg.matchAll(/#[0-9a-f]{3,8}\b/gi)].map(([hex]) => hex.toUpperCase())

describe("logo em SVG", () => {
  it.each(svgs)("%s existe, tem viewBox e está todo em contorno", (name) => {
    const svg = readSvg(name)

    expect(svg).toMatch(/viewBox="[\d.\s-]+"/)
    expect(svg).not.toMatch(/<image/)
    expect(svg).not.toMatch(/<text/)
    expect(svg).not.toMatch(/font-family/)
  })

  it.each(svgs.filter((name) => name !== "yespack-mono-branco.svg"))(
    "%s só usa cores do yespack.json",
    (name) => {
      const colors = colorsIn(readSvg(name))

      expect(colors.length).toBeGreaterThan(0)
      for (const hex of colors) expect(tokenColors).toContain(hex)
    }
  )

  it("a versão branca só usa #FFFFFF", () => {
    const colors = colorsIn(readSvg("yespack-mono-branco.svg"))

    expect(colors.length).toBeGreaterThan(0)
    expect(new Set(colors)).toEqual(new Set(["#FFFFFF"]))
  })

  it("a versão colorida usa o verde e o azul do logo", () => {
    const colors = colorsIn(readSvg("yespack-horizontal-slogan.svg"))
    const { green, blue, neutral } = yespack.colors.scales

    expect(colors).toContain(green["500"])
    expect(colors).toContain(blue["500"])
    expect(colors).toContain(neutral["900"])
  })

  it("o ícone tem viewBox quadrado", () => {
    const [, , width, height] = readSvg("yespack-icone.svg")
      .match(/viewBox="([^"]+)"/)![1]
      .trim()
      .split(/\s+/)
      .map(Number)

    expect(width).toBe(height)
  })
})

describe("ícones e imagem de compartilhamento", () => {
  it.each([
    ["src/app/apple-icon.png", 180, 180],
    ["public/icon-512.png", 512, 512],
    ["src/app/opengraph-image.png", 1200, 630],
  ])("%s tem %ix%i", async (path, width, height) => {
    const meta = await sharp(new URL(path, appDir).pathname).metadata()

    expect([meta.width, meta.height]).toEqual([width, height])
  })

  it("favicon.ico existe e não está vazio", () => {
    const ico = new URL("src/app/favicon.ico", appDir)

    expect(existsSync(ico)).toBe(true)
    expect(statSync(ico).size).toBeGreaterThan(0)
  })

  it("icon.svg do app é o ícone da marca", () => {
    expect(readFileSync(new URL("src/app/icon.svg", appDir), "utf8")).toBe(
      readSvg("yespack-icone.svg")
    )
  })

  it("as imagens do starter foram removidas", () => {
    for (const path of [
      "src/app/opengraph-image.jpg",
      "src/app/twitter-image.jpg",
      "public/favicon.ico",
    ]) {
      expect(existsSync(new URL(path, appDir))).toBe(false)
    }
  })
})
