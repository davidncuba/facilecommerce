import { readFileSync } from "node:fs"
import makecubJson from "../../tokens/makecub.json"
import { StoreTokens } from "../../tokens/schema"

export * from "../shared/layout"

export const tokens = StoreTokens.parse(makecubJson)

export const SLOGAN = "You design it. We make it."
export const GBP = { currencyCode: "gbp", locale: "en-GB" } as const

const svg = (name: string) =>
  readFileSync(
    new URL(
      `../../../../docs/brand/makecub/logo/makecub-${name}.svg`,
      import.meta.url
    )
  )

export const logo = (name: string) =>
  `data:image/svg+xml;base64,${svg(name).toString("base64")}`

/** Largura e altura do SVG, tiradas do próprio arquivo. */
export const logoSize = (name: string) => {
  const [, , width, height] = svg(name)
    .toString()
    .match(/viewBox="([^"]+)"/)![1]
    .split(" ")
    .map(Number)

  return { width, height }
}
