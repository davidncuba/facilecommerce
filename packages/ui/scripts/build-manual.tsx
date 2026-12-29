/*
 * Gera docs/brand/yespack/manual.html: seções em manual/, componentes reais, CSS
 * compilado pelo Tailwind e fontes e SVGs embutidos (abre offline).
 */
import { execFileSync } from "node:child_process"
import { readFileSync, writeFileSync } from "node:fs"
import { createRequire } from "node:module"
import { dirname, join } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
import { renderToStaticMarkup } from "react-dom/server"
import { Manual } from "../manual"
import { tokens } from "../manual/shared"

const require = createRequire(import.meta.url)

export const renderBody = () => renderToStaticMarkup(<Manual />)

function fontFace(family: string, weight: string, file: string) {
  const data = readFileSync(require.resolve(file)).toString("base64")

  return `@font-face{font-family:"${family}";src:url(data:font/woff2;base64,${data}) format("woff2");font-weight:${weight};font-style:normal;font-display:block}`
}

// Os nomes das famílias vêm dos tokens, os mesmos usados pelo tema.
const fonts = () =>
  [
    fontFace(
      tokens.fonts.heading,
      "100 900",
      "@fontsource-variable/archivo/files/archivo-latin-wght-normal.woff2"
    ),
    ...["400", "500", "600", "700"].map((weight) =>
      fontFace(
        tokens.fonts.body,
        weight,
        `@fontsource/inter/files/inter-latin-${weight}-normal.woff2`
      )
    ),
  ].join("")

function compileCss() {
  const manifest = require.resolve("@tailwindcss/cli/package.json")
  const bin = join(dirname(manifest), require(manifest).bin.tailwindcss)

  return execFileSync(
    process.execPath,
    [bin, "--input", "manual.css", "--minify"],
    {
      cwd: fileURLToPath(new URL("../manual/", import.meta.url)),
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    }
  )
}

function build() {
  const html = [
    "<!DOCTYPE html>",
    '<html lang="pt-BR">',
    "<head>",
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    "<title>Yespack · Manual da marca</title>",
    `<style>${fonts()}</style>`,
    `<style>${compileCss()}</style>`,
    "</head>",
    "<body>",
    renderBody(),
    "</body>",
    "</html>",
    "",
  ].join("\n")
  const out = new URL("../../../docs/brand/yespack/manual.html", import.meta.url)

  writeFileSync(out, html)
  console.log(
    `${fileURLToPath(out)}: ${(Buffer.byteLength(html) / 1024).toFixed(0)} KiB`
  )
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  build()
}
