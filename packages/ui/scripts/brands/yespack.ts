/*
 * Logo da Yespack em vetor.
 *
 * O símbolo é desenhado à mão a partir do PNG de referência
 * (docs/brand/yespack/logo/source/yespack-logo-original.png). As coordenadas do
 * símbolo estão numa grade de "unidades de desenho" que equivale ao PNG de
 * referência ampliado 2x; `toLayout` converte para a grade do layout, que
 * equivale ao PNG de referência em 1x.
 *
 * O letreiro e o slogan saem em contorno (sem fonte no SVG):
 * - "YESPACK": Archivo variável, wght 900, largura reduzida (eixo wdth) para
 *   chegar à proporção do original;
 * - slogan: Inter 500.
 */
import { StoreTokens } from "../../tokens/schema"
import yespackJson from "../../tokens/yespack.json"
import {
  add,
  roundedPath,
  scale,
  sub,
  unit,
  lineCircle,
  offsetLine,
  loadFont,
  repo,
  svgDocument,
  WHITE,
  type Brand,
  type Point,
} from "../brand-export"

const { scales } = StoreTokens.parse(yespackJson).colors
const brandColors = {
  green: scales.green["500"],
  blue: scales.blue["500"],
  slate: scales.neutral["900"],
  white: WHITE,
}

const SLOGAN = "Embalagens que valorizam o seu produto."
const WORDMARK_WIDTH_AXIS = 85

/* ------------------------------------------------------------------ */
/* Símbolo (caixa + C + check)                                        */
/* ------------------------------------------------------------------ */

/** Limites do símbolo em unidades de desenho. */
const SYMBOL_BOX = { x1: 50, y1: 34, x2: 988, y2: 932 }

const CORNER = 10
const RING_CENTER: Point = [728, 660]
const RING_OUTER = 250
const RING_INNER = 196
/* Folga entre o check e as pontas do C (acima e abaixo do braço longo). */
const CHECK_GAP_UPPER = 44
const CHECK_GAP_LOWER = 76

/* Check: ponta curta, vértice interno, ponta longa, vértice de baixo. */
const CHECK_SHORT_TOP: Point = [652, 592]
const CHECK_INNER: Point = [752, 643]
/* A ponta para no alinhamento do contorno externo do C: no original ela
   passa da caixa e encosta no letreiro. */
const CHECK_TIP: Point = [986, 518]
const CHECK_BOTTOM: Point = [740, 766]
const CHECK_SHORT_BOTTOM: Point = [624, 630]

function symbolPaths(map: (p: Point) => Point, k: number) {
  const topFace = roundedPath(
    [
      { point: [93, 234], radius: CORNER },
      { point: [470, 38], radius: CORNER },
      { point: [836, 219], radius: CORNER },
      { point: [452, 424], radius: CORNER },
    ],
    map,
    k
  )

  const leftFace = roundedPath(
    [
      { point: [52, 284], radius: CORNER },
      { point: [426, 478], radius: CORNER },
      { point: [426, 930], radius: CORNER },
      { point: [52, 740], radius: CORNER },
    ],
    map,
    k
  )

  const faceTL: Point = [470, 480]
  const faceTR: Point = [865, 275]
  const faceBL: Point = [470, 930]
  const faceSlope = sub(faceTR, faceTL)

  // Onde a borda direita da face encontra o contorno externo do C.
  const edgeHit: Point = [
    faceTR[0],
    RING_CENTER[1] - Math.sqrt(RING_OUTER ** 2 - (faceTR[0] - RING_CENTER[0]) ** 2),
  ]

  // Cortes do C: paralelos aos dois lados do braço longo do check.
  const upperDir = sub(CHECK_TIP, CHECK_INNER)
  const lowerDir = sub(CHECK_TIP, CHECK_BOTTOM)
  const upperCut = offsetLine(CHECK_INNER, upperDir, CHECK_GAP_UPPER)
  const lowerCut = offsetLine(CHECK_BOTTOM, lowerDir, -CHECK_GAP_LOWER)
  const upperOuter = lineCircle(upperCut, upperDir, RING_CENTER, RING_OUTER)
  const upperInner = lineCircle(upperCut, upperDir, RING_CENTER, RING_INNER)
  const lowerOuter = lineCircle(lowerCut, lowerDir, RING_CENTER, RING_OUTER)
  const lowerInner = lineCircle(lowerCut, lowerDir, RING_CENTER, RING_INNER)

  // Onde o contorno externo do C encontra a borda de baixo da face.
  const bottomHit = (() => {
    const d = unit(faceSlope)
    const f = sub(faceBL, RING_CENTER)
    const b = 2 * (f[0] * d[0] + f[1] * d[1])
    const c = f[0] ** 2 + f[1] ** 2 - RING_OUTER ** 2
    const t = (-b - Math.sqrt(b * b - 4 * c)) / 2

    return add(faceBL, scale(d, t))
  })()

  const blue = roundedPath(
    [
      { point: edgeHit },
      { arc: { to: upperOuter, r: RING_OUTER, large: 0, sweep: 1 } },
      { point: upperInner },
      { arc: { to: lowerInner, r: RING_INNER, large: 1, sweep: 0 } },
      { point: lowerOuter },
      { arc: { to: bottomHit, r: RING_OUTER, large: 0, sweep: 1 } },
      { point: faceBL, radius: CORNER },
      { point: faceTL, radius: CORNER },
      { point: faceTR, radius: CORNER },
    ],
    map,
    k
  )

  const check = roundedPath(
    [
      { point: CHECK_SHORT_TOP, radius: 18 },
      { point: CHECK_INNER, radius: 6 },
      { point: CHECK_TIP, radius: 3 },
      { point: CHECK_BOTTOM, radius: 14 },
      { point: CHECK_SHORT_BOTTOM, radius: 18 },
    ],
    map,
    k
  )

  return { green: [topFace, leftFace, check], blue: [blue] }
}

async function loadFonts() {
  const [archivo, inter] = await Promise.all([
    loadFont("@fontsource-variable/archivo/files/archivo-latin-wdth-normal.woff2"),
    loadFont("@fontsource/inter/files/inter-latin-500-normal.woff"),
  ])

  return { archivo, inter }
}

type Fonts = Awaited<ReturnType<typeof loadFonts>>

/* ------------------------------------------------------------------ */
/* Layout                                                             */
/* ------------------------------------------------------------------ */

/* Medidas do PNG de referência, em pixels (grade do layout). */
const SYMBOL_ORIGIN: Point = [80, 90]
const WORDMARK_LEFT = 616
const WORDMARK_CAP_TOP = 229
const WORDMARK_BASELINE = 461
const WORDMARK_RIGHT = 2066
const SLOGAN_LEFT = 640
const SLOGAN_BASELINE = 555
const SLOGAN_X_HEIGHT = 36

const toLayout = (p: Point): Point => add(scale(p, 0.5), SYMBOL_ORIGIN)

function wordmark(fonts: Fonts, baseline: number) {
  const { archivo } = fonts
  const options = { variation: { wght: 900, wdth: WORDMARK_WIDTH_AXIS } }
  const capHeight = archivo.tables.os2.sCapHeight / archivo.unitsPerEm
  const size = (WORDMARK_BASELINE - WORDMARK_CAP_TOP) / capHeight

  // Ajusta o espaçamento para o letreiro ocupar a mesma largura do original.
  const natural = archivo.getPath("YESPACK", 0, 0, size, options).getBoundingBox()
  const letterSpacing =
    (WORDMARK_RIGHT - WORDMARK_LEFT - (natural.x2 - natural.x1)) / 6 / size
  const x = WORDMARK_LEFT - natural.x1
  const glyphs = archivo.getPaths("YESPACK", x, baseline, size, {
    ...options,
    letterSpacing,
  })
  const data = glyphs.map((path) => path.toPathData({ decimalPlaces: 1, flipY: false }))

  return { yes: data.slice(0, 3).join(""), pack: data.slice(3).join("") }
}

function slogan(fonts: Fonts, baseline: number) {
  const { inter } = fonts
  const size = SLOGAN_X_HEIGHT / (inter.tables.os2.sxHeight / inter.unitsPerEm)
  const natural = inter.getPath(SLOGAN, 0, 0, size).getBoundingBox()
  const letterSpacing =
    (WORDMARK_RIGHT - SLOGAN_LEFT - (natural.x2 - natural.x1)) /
    (SLOGAN.length - 1) /
    size

  return inter
    .getPath(SLOGAN, SLOGAN_LEFT - natural.x1, baseline, size, { letterSpacing })
    .toPathData({ decimalPlaces: 1, flipY: false })
}

type Palette = { green: string; blue: string; slate: string }

async function buildLogos() {
  const fonts = await loadFonts()
  const symbol = symbolPaths(toLayout, 0.5)

  const symTop = toLayout([0, SYMBOL_BOX.y1])[1]
  const symBottom = toLayout([0, SYMBOL_BOX.y2])[1]
  const symLeft = toLayout([SYMBOL_BOX.x1, 0])[0]

  // Com slogan: posições do original.
  const withSlogan = {
    words: wordmark(fonts, WORDMARK_BASELINE),
    slogan: slogan(fonts, SLOGAN_BASELINE),
  }
  const sloganBottom = SLOGAN_BASELINE + 14

  // Sem slogan: letreiro centrado na altura do símbolo.
  const symMiddle = (symTop + symBottom) / 2
  const capHalf = (WORDMARK_BASELINE - WORDMARK_CAP_TOP) / 2
  const plainWords = wordmark(fonts, symMiddle + capHalf)

  const pad = 2
  const horizontalBox: [number, number, number, number] = [
    symLeft - pad,
    symTop - pad,
    WORDMARK_RIGHT - symLeft + 2 * pad,
    symBottom - symTop + 2 * pad,
  ]
  const sloganBox: [number, number, number, number] = [
    symLeft - pad,
    symTop - pad,
    WORDMARK_RIGHT - symLeft + 2 * pad,
    Math.max(symBottom, sloganBottom) - symTop + 2 * pad,
  ]

  const horizontal = (p: Palette) =>
    svgDocument("Yespack", horizontalBox, [
      [p.green, [...symbol.green, plainWords.yes]],
      [p.blue, [...symbol.blue, plainWords.pack]],
    ])

  const color: Palette = brandColors
  const mono = (c: string): Palette => ({ green: c, blue: c, slate: c })

  // Ícone: só o símbolo, em viewBox quadrado com o símbolo centrado.
  const iconSymbol = symbolPaths((p) => p, 1)
  const iconW = SYMBOL_BOX.x2 - SYMBOL_BOX.x1
  const iconH = SYMBOL_BOX.y2 - SYMBOL_BOX.y1
  const side = Math.max(iconW, iconH) + 2 * pad
  const iconBox: [number, number, number, number] = [
    SYMBOL_BOX.x1 - (side - iconW) / 2,
    SYMBOL_BOX.y1 - (side - iconH) / 2,
    side,
    side,
  ]

  return {
    "yespack-horizontal.svg": horizontal(color),
    "yespack-horizontal-slogan.svg": svgDocument("Yespack", sloganBox, [
      [color.green, [...symbol.green, withSlogan.words.yes]],
      [color.blue, [...symbol.blue, withSlogan.words.pack]],
      [color.slate, [withSlogan.slogan]],
    ]),
    "yespack-icone.svg": svgDocument("Yespack", iconBox, [
      [color.green, iconSymbol.green],
      [color.blue, iconSymbol.blue],
    ]),
    "yespack-mono-escuro.svg": horizontal(mono(brandColors.slate)),
    "yespack-mono-branco.svg": horizontal(mono(brandColors.white)),
  }
}

const app = new URL("apps/store-yespack/", repo)

export const yespack: Brand = {
  name: "yespack",
  logoDir: new URL("docs/brand/yespack/logo/", repo),
  buildLogos,
  icon: "yespack-icone.svg",
  appIcon: { svg: "yespack-icone.svg", background: brandColors.white },
  social: "yespack-horizontal-slogan.svg",
  onDark: ["yespack-mono-branco.svg"],
  darkColor: brandColors.slate,
  accentColor: brandColors.green,
  app: {
    iconSvg: new URL("src/app/icon.svg", app),
    favicon: new URL("src/app/favicon.ico", app),
    appleIcon: new URL("src/app/apple-icon.png", app),
    icon512: new URL("public/icon-512.png", app),
    openGraph: new URL("src/app/opengraph-image.png", app),
  },
}
