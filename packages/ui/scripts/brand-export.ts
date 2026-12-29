/* Geometria, fontes e exportações comuns aos logos de todas as marcas. */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { createRequire } from "node:module"
import { fileURLToPath } from "node:url"
import opentype from "opentype.js"
import pngToIco from "png-to-ico"
import sharp from "sharp"
import { decompress } from "wawoff2"

const require = createRequire(import.meta.url)

export const repo = new URL("../../../", import.meta.url)
export const WHITE = "#FFFFFF"

export type Brand = {
  name: string
  logoDir: URL
  buildLogos(): Promise<Record<string, string>>
  /** SVG quadrado do favicon. */
  icon: string
  /** Ícones de 180 e 512px. */
  appIcon: { svg: string; background: string }
  /** SVG da imagem de compartilhamento. */
  social: string
  /** SVGs claros: a prévia em PNG sai sobre `darkColor`. */
  onDark: string[]
  darkColor: string
  /** Faixa da imagem de compartilhamento. */
  accentColor: string
  app: Record<"iconSvg" | "favicon" | "appleIcon" | "icon512" | "openGraph", URL>
}

export type Point = [number, number]

/* ------------------------------------------------------------------ */
/* Geometria                                                          */
/* ------------------------------------------------------------------ */

export const fmt = (n: number) => String(Math.round(n * 10) / 10)

export const add = (a: Point, b: Point): Point => [a[0] + b[0], a[1] + b[1]]
export const sub = (a: Point, b: Point): Point => [a[0] - b[0], a[1] - b[1]]
export const scale = (a: Point, k: number): Point => [a[0] * k, a[1] * k]
export const len = (a: Point) => Math.hypot(a[0], a[1])
export const unit = (a: Point) => scale(a, 1 / len(a))

/** Interseção da reta `p + t*d` com o círculo; devolve a de maior `t`. */
export function lineCircle(p: Point, d: Point, c: Point, r: number): Point {
  const f = sub(p, c)
  const a = d[0] ** 2 + d[1] ** 2
  const b = 2 * (f[0] * d[0] + f[1] * d[1])
  const k = f[0] ** 2 + f[1] ** 2 - r * r
  const disc = b * b - 4 * a * k

  if (disc < 0) {
    throw new Error("reta não cruza o círculo")
  }

  const t = (-b + Math.sqrt(disc)) / (2 * a)

  return add(p, scale(d, t))
}

/** Desloca a reta (p, p+d) pela distância `dist` na normal à esquerda. */
export const offsetLine = (p: Point, d: Point, dist: number): Point => {
  const n = unit([d[1], -d[0]])

  return add(p, scale(n, dist))
}

/**
 * Caminho de comandos onde cada vértice pode ter canto arredondado.
 * Segmentos de arco são passados como `{ arc }` e não são arredondados.
 */
export type Segment =
  | { point: Point; radius?: number }
  | { arc: { to: Point; r: number; large: 0 | 1; sweep: 0 | 1 } }

export function roundedPath(segments: Segment[], map: (p: Point) => Point, k: number) {
  const pointOf = (s: Segment) => ("point" in s ? s.point : s.arc.to)
  const n = segments.length
  const out: string[] = []
  const P = (p: Point) => {
    const [x, y] = map(p)

    return `${fmt(x)} ${fmt(y)}`
  }

  segments.forEach((seg, i) => {
    const prev = pointOf(segments[(i - 1 + n) % n])
    const next = segments[(i + 1) % n]
    const cmd = i === 0 ? "M" : "L"

    if ("arc" in seg) {
      const { to, r, large, sweep } = seg.arc

      if (i === 0) {
        out.push(`M${P(to)}`)
      } else {
        out.push(`A${fmt(r * k)} ${fmt(r * k)} 0 ${large} ${sweep} ${P(to)}`)
      }

      return
    }

    const radius = seg.radius ?? 0
    const nextPoint = "point" in next ? next.point : next.arc.to

    if (!radius || "arc" in next) {
      out.push(`${cmd}${P(seg.point)}`)

      return
    }

    const inDir = unit(sub(seg.point, prev))
    const outDir = unit(sub(nextPoint, seg.point))
    const a = sub(seg.point, scale(inDir, radius))
    const b = add(seg.point, scale(outDir, radius))

    out.push(`${cmd}${P(a)}`, `Q${P(seg.point)} ${P(b)}`)
  })

  return `${out.join("")}Z`
}

const toArrayBuffer = (buf: Uint8Array) =>
  buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer

// O wawoff2 devolve lixo quando duas descompactações correm juntas: uma por vez.
let queue: Promise<unknown> = Promise.resolve()

/** Fonte de um pacote @fontsource (woff ou woff2). */
export function loadFont(file: string) {
  const font = queue.then(async () => {
    const data = readFileSync(require.resolve(file))

    return opentype.parse(
      toArrayBuffer(file.endsWith(".woff2") ? await decompress(data) : data)
    )
  })

  queue = font.catch(() => {})

  return font
}

export function svgDocument(
  title: string,
  viewBox: [number, number, number, number],
  layers: [string, string[]][]
) {
  const [x, y, w, h] = viewBox.map((n) => Math.round(n))
  const paths = layers
    .filter(([, d]) => d.length)
    .map(([fill, d]) => `  <path fill="${fill}" d="${d.join("")}"/>`)

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x} ${y} ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${title}">`,
    `  <title>${title}</title>`,
    ...paths,
    "</svg>",
    "",
  ].join("\n")
}

const png = (svg: string, width: number, height = width) =>
  sharp(Buffer.from(svg), { density: 300 })
    .resize(width, height, {
      fit: "contain",
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    })
    .png()
    .toBuffer()

/** Ícone com margem e fundo cheio, para ícones de app. */
async function appIcon(svg: string, size: number, background: string) {
  const symbol = await png(svg, Math.round(size * 0.8))

  return sharp({ create: { width: size, height: size, channels: 4, background } })
    .composite([{ input: symbol, gravity: "center" }])
    .png()
    .toBuffer()
}

async function openGraph(svg: string, accentColor: string) {
  const width = 1200
  const height = 630
  const band = 8
  const logo = await png(svg, 880, 300)

  return sharp({ create: { width, height, channels: 4, background: WHITE } })
    .composite([
      { input: logo, top: Math.round((height - band - 300) / 2), left: 160 },
      {
        input: {
          create: { width, height: band, channels: 4, background: accentColor },
        },
        top: height - band,
        left: 0,
      },
    ])
    .png()
    .toBuffer()
}

export async function exportBrand(brand: Brand) {
  const logos = await brand.buildLogos()
  const pngDir = new URL("png/", brand.logoDir)

  mkdirSync(pngDir, { recursive: true })
  for (const target of Object.values(brand.app)) {
    mkdirSync(new URL(".", target), { recursive: true })
  }

  await Promise.all(
    Object.entries(logos).map(async ([name, svg]) => {
      writeFileSync(new URL(name, brand.logoDir), svg)

      const preview = sharp(Buffer.from(svg), { density: 300 }).resize({
        width: 1024,
      })

      if (brand.onDark.includes(name)) {
        preview.flatten({ background: brand.darkColor })
      }

      await preview
        .png()
        .toFile(fileURLToPath(new URL(name.replace(/\.svg$/, ".png"), pngDir)))
    })
  )

  const icon = logos[brand.icon]
  const app = logos[brand.appIcon.svg]
  const { background } = brand.appIcon

  writeFileSync(brand.app.iconSvg, icon)
  writeFileSync(
    brand.app.favicon,
    await pngToIco(
      await Promise.all([16, 32, 48].map((size) => png(icon, size)))
    )
  )
  writeFileSync(brand.app.appleIcon, await appIcon(app, 180, background))
  writeFileSync(brand.app.icon512, await appIcon(app, 512, background))
  writeFileSync(
    brand.app.openGraph,
    await openGraph(logos[brand.social], brand.accentColor)
  )
  console.log(`${brand.name}: ${Object.keys(logos).length} logos`)
}
