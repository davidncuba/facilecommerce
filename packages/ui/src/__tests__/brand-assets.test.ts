import { existsSync, readFileSync, statSync } from "node:fs"
import sharp from "sharp"
import { describe, expect, it } from "vitest"
import makecub from "../../tokens/makecub.json"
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

const makecubDir = new URL("docs/brand/makecub/", repo)
const readMakecub = (name: string) =>
  readFileSync(new URL(`logo/makecub-${name}.svg`, makecubDir), "utf8")
const { neutral, lilac, coral } = makecub.colors.scales

describe("logo MakeCub", () => {
  it.each([
    ["horizontal", [neutral["900"], coral["400"]]],
    ["horizontal-slogan", [neutral["900"], coral["400"]]],
    ["horizontal-reversed", ["#FFFFFF", lilac["300"]]],
    ["icon", [neutral["900"], coral["400"]]],
    ["icon-reversed", ["#FFFFFF", lilac["300"]]],
    ["mono-dark", [neutral["900"]]],
    ["mono-white", ["#FFFFFF"]],
  ])("%s está em contorno e só usa as cores certas", (name, expected) => {
    const svg = readMakecub(name)

    expect(svg).toMatch(/viewBox="[\d.\s-]+"/)
    expect(svg).not.toMatch(/<image|<text|font-family|stroke/)
    expect(svg).toContain('aria-label="makecub"')
    expect(new Set(colorsIn(svg))).toEqual(new Set(expected))
  })

  it.each(["icon", "icon-reversed"])("%s tem viewBox quadrado", (name) => {
    const [, , width, height] = readMakecub(name)
      .match(/viewBox="([^"]+)"/)![1]
      .split(/\s+/)
      .map(Number)

    expect(width).toBe(height)
  })

  it("o vão entre a tampa e o M continua visível em 16px", async () => {
    const { data, info } = await sharp(Buffer.from(readMakecub("icon")), {
      density: 300,
    })
      .resize(16, 16)
      .raw()
      .toBuffer({ resolveWithObject: true })
    const column = Array.from(
      { length: 16 },
      (_, y) => data[(y * 16 + 8) * info.channels + 3]
    )
    const solid = column.map((alpha) => alpha > 200)
    const inside = column.slice(solid.indexOf(true), solid.lastIndexOf(true) + 1)

    expect(Math.min(...inside)).toBeLessThan(160)
  })

  it.each([
    ["apple-icon.png", 180, 180],
    ["icon-512.png", 512, 512],
    ["opengraph-image.png", 1200, 630],
  ])("app/%s tem %ix%i", async (name, width, height) => {
    const meta = await sharp(new URL(`app/${name}`, makecubDir).pathname).metadata()

    expect([meta.width, meta.height]).toEqual([width, height])
  })

  it("o ícone de app tem fundo azul-marinho", async () => {
    const pixel = await sharp(new URL("app/icon-512.png", makecubDir).pathname)
      .extract({ left: 0, top: 0, width: 1, height: 1 })
      .raw()
      .toBuffer()

    expect([...pixel.subarray(0, 3)]).toEqual([0x25, 0x2b, 0x45])
  })

  it("favicon e icon.svg vêm do ícone colorido", () => {
    expect(statSync(new URL("app/favicon.ico", makecubDir)).size).toBeGreaterThan(0)
    expect(readFileSync(new URL("app/icon.svg", makecubDir), "utf8")).toBe(
      readMakecub("icon")
    )
  })
})
