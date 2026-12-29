import { toast } from "@medusajs/ui"
import { useQuery } from "@tanstack/react-query"
import { sdk } from "./sdk"

export type AttributeKind = "material" | "color" | "window_type"
export type AttributeStatus = "active" | "review"

export const ATTRIBUTE_KIND_LABELS: Record<AttributeKind, string> = {
  material: "Material",
  color: "Cor",
  window_type: "Visor",
}

export const ATTRIBUTE_STATUS_LABELS: Record<AttributeStatus, string> = {
  active: "Ativo",
  review: "A revisar",
}

export type AttributeValue = {
  id: string
  kind: AttributeKind
  label: string
  slug: string
  status: AttributeStatus
}

export type Tier = {
  min_quantity: number
  max_quantity: number | null
  discount_percent: number
}

export type TiersResponse = {
  enabled: boolean
  currency_code: string
  tiers: Tier[]
}

export type OptionAttributeKind = "color" | "window_type"

/** Formato de `GET /admin/products/:id/attribute-options`. */
export type ProductAttributeOptions = {
  options: {
    option_id: string
    title: string
    kind: OptionAttributeKind
    values: {
      id: string
      value: string
      valid: boolean
      /** Os outros produtos que ligam o valor: trocá-lo muda eles também. */
      other_products: { id: string; title: string }[]
    }[]
  }[]
  choices: Record<OptionAttributeKind, { id: string; label: string }[]>
  /** Campos da ficha de cada variante que vêm da opção. */
  locked_variants: Record<string, OptionAttributeKind[]>
}

export const attributeOptionsKey = (productId: string) => [
  "product-attribute-options",
  productId,
]

export const useProductAttributeOptions = (productId: string) =>
  useQuery({
    queryKey: attributeOptionsKey(productId),
    queryFn: () =>
      sdk.client.fetch<ProductAttributeOptions>(
        `/admin/products/${productId}/attribute-options`
      ),
  })

export const TIERS_KEY = ["wholesale", "tiers"]
export const OVERRIDES_KEY = ["wholesale", "overrides"]
export const ATTRIBUTES_KEY = ["attribute-values"]

export const useTiers = () =>
  useQuery({
    queryKey: TIERS_KEY,
    queryFn: () => sdk.client.fetch<TiersResponse>("/admin/wholesale/tiers"),
  })

export const useAttributeValues = () =>
  useQuery({
    queryKey: ATTRIBUTES_KEY,
    queryFn: () =>
      sdk.client.fetch<{ attribute_values: AttributeValue[] }>(
        "/admin/attribute-values",
        { query: { limit: 1000, order: "label" } }
      ),
  })

export const errorStatus = (error: unknown): number | undefined =>
  (error as { status?: number } | null)?.status

export const errorMessage = (error: unknown): string =>
  ((error as Error | null)?.message ?? "").replace(/^Invalid request: /, "")

export type FieldIssue = {
  /** Caminho do campo na entrada enviada; vazio quando a API não informa. */
  path: string[]
  message: string
}

const limitMessage = (limit: string) =>
  Number(limit) === 0 ? "Informe um valor maior que 0." : `O mínimo é ${limit}.`

/**
 * As mensagens de formato da API vêm em inglês e com o caminho do campo; aqui
 * viram pt-BR. As regras de negócio já vêm em pt-BR e passam como estão.
 */
export function parseIssues(error: unknown): FieldIssue[] {
  return errorMessage(error)
    .split("; ")
    .filter(Boolean)
    .map((part) => {
      const path = /for field '([^']*)'/.exec(part)?.[1]?.split(", ") ?? []
      const small = /too small, expected at least: '([^']*)'/.exec(part)
      const big = /too big, expected at most: '([^']*)'/.exec(part)
      let message = part
      if (small) {
        message = limitMessage(small[1])
      } else if (big) {
        message = `O máximo é ${big[1]}.`
      } else if (part.includes("not multiple of")) {
        message = "Use no máximo 2 casas decimais."
      } else if (part.startsWith("Expected type: 'int'")) {
        message = "Informe um número inteiro."
      }
      return { path, message }
    })
}

/** Gravações que recalculam preços: o 500 genérico vira aviso próprio. */
export function toastSaveError(error: unknown, fallback: string) {
  const status = errorStatus(error)
  if (!status || status >= 500) {
    toast.error(fallback)
    return
  }
  toast.error(parseIssues(error).map((issue) => issue.message).join(" "))
}

export const RECALCULATION_ERROR =
  "Não foi possível recalcular os preços. Tente de novo."

export const formatNumber = (value: number) =>
  value.toLocaleString("pt-BR", {
    useGrouping: false,
    maximumFractionDigits: 6,
  })

export const formatMoney = (value: number, currency: string) =>
  value.toLocaleString("pt-BR", {
    style: "currency",
    currency: currency.toUpperCase(),
  })

export const tierRange = (tier: {
  min_quantity: number
  max_quantity: number | null
}) =>
  tier.max_quantity === null
    ? `${tier.min_quantity} ou mais`
    : `${tier.min_quantity} a ${tier.max_quantity}`
