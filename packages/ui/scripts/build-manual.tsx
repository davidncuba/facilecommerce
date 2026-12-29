/*
 * Gera docs/brand/<marca>/manual.html: seções em manual/<marca>/, componentes reais, CSS
 * compilado pelo Tailwind e fontes e SVGs embutidos (abre offline).
 */
import { execFileSync } from "node:child_process"
import { readFileSync, writeFileSync } from "node:fs"
import { createRequire } from "node:module"
import { dirname, join } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
import { renderToStaticMarkup } from "react-dom/server"
import { Manual as MakecubManual } from "../manual/makecub"
import { Manual as YespackManual } from "../manual/yespack"
import makecubJson from "../tokens/makecub.json"
import yespackJson from "../tokens/yespack.json"

const require = createRequire(import.meta.url)

type Font = [weight: string, file: string]

const latin = (font: string, weights: string): Font => [
  weights,
  `@fontsource-variable/${font}/files/${font}-latin-wght-normal.woff2`,
]

// Os nomes das famílias vêm dos tokens, os mesmos usados pelo tema.
const manuals = {
  yespack: {
    Manual: YespackManual,
    lang: "pt-BR",
    title: "Yespack · Manual da marca",
    families: yespackJson.fonts,
    heading: [latin("archivo", "100 900")],
    body: ["400", "500", "600", "700"].map((weight): Font => [
      weight,
      `@fontsource/inter/files/inter-latin-${weight}-normal.woff2`,
    ]),
  },
  makecub: {
    Manual: MakecubManual,
    lang: "en-GB",
    title: "MakeCub · Brand manual",
    families: makecubJson.fonts,
    heading: [latin("outfit", "100 900")],
    body: [latin("figtree", "300 900")],
  },
}

type BrandName = keyof typeof manuals

export function renderBody(brand: BrandName) {
  const { Manual } = manuals[brand]

  return renderToStaticMarkup(<Manual />)
}

function fontFace(family: string, weight: string, file: string) {
  const data = readFileSync(require.resolve(file)).toString("base64")

  return `@font-face{font-family:"${family}";src:url(data:font/woff2;base64,${data}) format("woff2");font-weight:${weight};font-style:normal;font-display:block}`
}

const fonts = (brand: BrandName) => {
  const { families, heading, body } = manuals[brand]

  return [
    ...heading.map(([weight, file]) => fontFace(families.heading, weight, file)),
    ...body.map(([weight, file]) => fontFace(families.body, weight, file)),
  ].join("")
}

function compileCss(brand: BrandName) {
  const manifest = require.resolve("@tailwindcss/cli/package.json")
  const bin = join(dirname(manifest), require(manifest).bin.tailwindcss)

  return execFileSync(
    process.execPath,
    [bin, "--input", "manual.css", "--minify"],
    {
      cwd: fileURLToPath(new URL(`../manual/${brand}/`, import.meta.url)),
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    }
  )
}

function build(brand: BrandName) {
  const { lang, title } = manuals[brand]
  const html = [
    "<!DOCTYPE html>",
    `<html lang="${lang}">`,
    "<head>",
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<title>${title}</title>`,
    `<style>${fonts(brand)}</style>`,
    `<style>${compileCss(brand)}</style>`,
    "</head>",
    "<body>",
    renderBody(brand),
    "</body>",
    "</html>",
    "",
  ].join("\n")
  const out = new URL(
    `../../../docs/brand/${brand}/manual.html`,
    import.meta.url
  )

  writeFileSync(out, html)
  console.log(
    `${fileURLToPath(out)}: ${(Buffer.byteLength(html) / 1024).toFixed(0)} KiB`
  )
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  build("yespack")
  build("makecub")
}
