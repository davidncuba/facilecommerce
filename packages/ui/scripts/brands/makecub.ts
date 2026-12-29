/*
 * Logo da MakeCub em vetor: um cubo cuja frente forma o M, com a face de cima
 * solta como tampa. O letreiro é Outfit 700 e o slogan, Figtree 500, ambos em
 * contorno. O ponto final é um cubinho visto de frente (hexágono).
 */
import makecubJson from "../../tokens/makecub.json"
import { StoreTokens } from "../../tokens/schema"
import {
  add,
  fmt,
  loadFont,
  repo,
  scale,
  sub,
  svgDocument,
  unit,
  WHITE,
  type Brand,
  type Point,
} from "../brand-export"

const { scales } = StoreTokens.parse(makecubJson).colors
const navy = scales.neutral["900"]
const coral = scales.coral["400"]
const lilac = scales.lilac["300"]

const SLOGAN = "You design it. We make it."

/** Desenho em unidades do estudo; o SVG sai 4x maior, com coordenadas limpas. */
const K = 4
/** Metade do traço do estudo: arredonda os cantos externos. */
const SOFT = 5

const M: Point[] = [
  [-81, -42], [0, 5], [81, -42], [81, 48], [46, 68],
  [46, 26], [0, 53], [-46, 26], [-46, 68], [-81, 48],
]
const LID: Point[] = [[0, -101], [74, -58], [0, -15.5], [-74, -58]]
/** O ícone abre um pouco mais o vão, para ele não sumir em 16px. */
const ICON_LIFT = 6

/** Contorno do polígono (sentido horário na tela) engrossado em `soft`. */
function softPolygon(points: Point[], soft: number) {
  const n = points.length
  const at = (p: Point) => `${fmt(p[0] * K)} ${fmt(p[1] * K)}`
  const out: string[] = []

  points.forEach((point, i) => {
    const before = unit(sub(point, points[(i - 1 + n) % n]))
    const after = unit(sub(points[(i + 1) % n], point))
    const normal = ([x, y]: Point): Point => [y, -x]
    const turn = before[0] * after[1] - before[1] * after[0]
    const cmd = i === 0 ? "M" : "L"

    if (turn > 0) {
      const from = add(point, scale(normal(before), soft))
      const to = add(point, scale(normal(after), soft))

      out.push(`${cmd}${at(from)}`, `A${soft * K} ${soft * K} 0 0 1 ${at(to)}`)
    } else {
      // Canto interno: encontro das duas arestas deslocadas.
      const sum = add(normal(before), normal(after))
      const size = (2 * soft) / (sum[0] ** 2 + sum[1] ** 2)

      out.push(`${cmd}${at(add(point, scale(sum, size)))}`)
    }
  })

  return `${out.join("")}Z`
}

const symbol = (lift = 0) => ({
  m: softPolygon(M, SOFT),
  lid: softPolygon(LID.map(([x, y]): Point => [x, y - lift]), SOFT),
})

const hexagon = ([cx, cy]: Point, r: number) =>
  softPolygon(
    Array.from({ length: 6 }, (_, i): Point => {
      const angle = (Math.PI / 3) * i - Math.PI / 2

      return [cx + r * Math.cos(angle), cy + r * Math.sin(angle)]
    }),
    r * 0.15
  )

const WORD_LEFT = 118
const WORD_SIZE = 124
const DOT = 13

type Palette = { base: string; accent: string }

async function buildLogos() {
  const [outfit, figtree] = await Promise.all([
    loadFont("@fontsource-variable/outfit/files/outfit-latin-wght-normal.woff2"),
    loadFont("@fontsource-variable/figtree/files/figtree-latin-wght-normal.woff2"),
  ])
  const numbers = { decimalPlaces: 1, flipY: false }

  function wordmark(baseline: number) {
    const options = { variation: { wght: 700 }, letterSpacing: -0.015 }
    const size = WORD_SIZE * K
    const left = outfit.getPath("makecub", 0, 0, size, options).getBoundingBox().x1
    const path = outfit.getPath(
      "makecub", WORD_LEFT * K - left, baseline * K, size, options
    )
    const end = path.getBoundingBox().x2 / K
    const dot: Point = [end + 6 + DOT, baseline - DOT]

    return {
      word: path.toPathData(numbers),
      dot: hexagon(dot, DOT),
      right: dot[0] + DOT,
    }
  }

  function slogan(baseline: number, right: number) {
    const options = { variation: { wght: 500 } }
    const natural = figtree.getPath(SLOGAN, 0, 0, 100, options).getBoundingBox()
    const size = (((right - WORD_LEFT) * K) / (natural.x2 - natural.x1)) * 100

    return figtree
      .getPath(
        SLOGAN, WORD_LEFT * K - (natural.x1 * size) / 100, baseline * K, size, options
      )
      .toPathData(numbers)
  }

  const top = -107
  const bottom = 75
  const box = (right: number): [number, number, number, number] => [
    -87 * K, top * K, (right + 88) * K, (bottom - top) * K,
  ]

  const plain = wordmark(31)
  const raised = wordmark(8)
  const mark = symbol()
  const horizontal = ({ base, accent }: Palette) =>
    svgDocument("makecub", box(plain.right), [
      [base, [mark.m, plain.word]],
      [accent, [mark.lid, plain.dot]],
    ])

  const iconMark = symbol(ICON_LIFT)
  const side = bottom - top + ICON_LIFT + 2
  const iconBox: [number, number, number, number] = [
    (-side / 2) * K, (top - ICON_LIFT - 1) * K, side * K, side * K,
  ]
  const icon = ({ base, accent }: Palette) =>
    svgDocument("makecub", iconBox, [
      [base, [iconMark.m]],
      [accent, [iconMark.lid]],
    ])

  const colour = { base: navy, accent: coral }
  const reversed = { base: WHITE, accent: lilac }

  return {
    "makecub-horizontal.svg": horizontal(colour),
    "makecub-horizontal-slogan.svg": svgDocument("makecub", box(raised.right), [
      [navy, [mark.m, raised.word, slogan(61, raised.right)]],
      [coral, [mark.lid, raised.dot]],
    ]),
    "makecub-horizontal-reversed.svg": horizontal(reversed),
    "makecub-icon.svg": icon(colour),
    "makecub-icon-reversed.svg": icon(reversed),
    "makecub-mono-dark.svg": horizontal({ base: navy, accent: navy }),
    "makecub-mono-white.svg": horizontal({ base: WHITE, accent: WHITE }),
  }
}

const dir = new URL("docs/brand/makecub/", repo)

export const makecub: Brand = {
  name: "makecub",
  logoDir: new URL("logo/", dir),
  buildLogos,
  icon: "makecub-icon.svg",
  appIcon: { svg: "makecub-icon-reversed.svg", background: navy },
  social: "makecub-horizontal-slogan.svg",
  onDark: [
    "makecub-horizontal-reversed.svg",
    "makecub-icon-reversed.svg",
    "makecub-mono-white.svg",
  ],
  darkColor: navy,
  accentColor: coral,
  // A loja ainda não existe: os arquivos ficam prontos para copiar.
  app: {
    iconSvg: new URL("app/icon.svg", dir),
    favicon: new URL("app/favicon.ico", dir),
    appleIcon: new URL("app/apple-icon.png", dir),
    icon512: new URL("app/icon-512.png", dir),
    openGraph: new URL("app/opengraph-image.png", dir),
  },
}
