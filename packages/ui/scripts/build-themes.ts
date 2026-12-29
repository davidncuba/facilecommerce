import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs"
import { fileURLToPath, pathToFileURL } from "node:url"
import { StoreTokens } from "../tokens/schema"

const tokensDir = new URL("../tokens/", import.meta.url)
const themesDir = new URL("../src/themes/", import.meta.url)

/** Escalas que src/styles/base.css já mapeia para utilitários do Tailwind. */
export const BASE_SCALES: readonly string[] = ["green", "blue", "neutral"]

const fontStack = (family: string) =>
  `"${family}", ui-sans-serif, system-ui, sans-serif`

export function renderTheme(tokens: StoreTokens): string {
  const { colors, fonts, radius, shadows } = tokens

  const variables: [string, string][] = [
    ...Object.entries(colors.scales).flatMap(([scale, steps]) =>
      Object.entries(steps).map(([step, hex]): [string, string] => [
        `${scale}-${step}`,
        hex,
      ])
    ),
    ...Object.entries(colors.semantic),
    ["font-heading", fontStack(fonts.heading)],
    ["font-body", fontStack(fonts.body)],
    ["radius", `${radius.base}px`],
    ["shadow-sm", shadows.sm],
    ["shadow-md", shadows.md],
  ]

  // As escalas próprias da marca levam o mapeamento junto com o tema.
  const ownScales = Object.entries(colors.scales).flatMap(([scale, steps]) =>
    BASE_SCALES.includes(scale)
      ? []
      : Object.keys(steps).map((step) => `${scale}-${step}`)
  )

  return [
    `/* Tema "${tokens.name}": gerado por build-themes — não editar. */`,
    ":root {",
    ...variables.map(([name, value]) => `  --${name}: ${value};`),
    "}",
    ...(ownScales.length
      ? [
          "",
          "@theme inline {",
          ...ownScales.map((name) => `  --color-${name}: var(--${name});`),
          "}",
        ]
      : []),
    "",
  ].join("\n")
}

function buildThemes() {
  mkdirSync(themesDir, { recursive: true })

  for (const file of readdirSync(tokensDir)) {
    if (!file.endsWith(".json")) {
      continue
    }

    const tokens = StoreTokens.parse(
      JSON.parse(readFileSync(new URL(file, tokensDir), "utf8"))
    )
    const target = new URL(`${tokens.name}.css`, themesDir)

    writeFileSync(target, renderTheme(tokens))
    console.log(fileURLToPath(target))
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  buildThemes()
}
