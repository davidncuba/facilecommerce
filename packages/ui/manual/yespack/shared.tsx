import { readFileSync } from "node:fs"
import { StoreTokens } from "../../tokens/schema"
import yespackJson from "../../tokens/yespack.json"

export * from "../shared/layout"

export const tokens = StoreTokens.parse(yespackJson)

export const SLOGAN = "Embalagens que valorizam o seu produto."
export const POSITIONING =
  "embalagem bonita que valoriza a sua marca, com preço de fábrica"

export const logo = (name: string) => {
  const svg = readFileSync(
    new URL(
      `../../../../docs/brand/yespack/logo/yespack-${name}.svg`,
      import.meta.url
    )
  )

  return `data:image/svg+xml;base64,${svg.toString("base64")}`
}
