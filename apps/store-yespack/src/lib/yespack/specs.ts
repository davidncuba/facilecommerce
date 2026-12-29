import { sdk } from "@lib/config"
import { CATALOG_REVALIDATE_SECONDS } from "@lib/yespack/cache"
import { getAuthHeaders, getCacheOptions } from "@lib/data/cookies"

export type Dims = { length: number; width: number; height: number }

export type VariantSpecView = {
  minQuantity: number
  stepQuantity: number
  productionDays: number | null
  material: string | null
  color: string | null
  windowType: string | null
  grammageGsm: number | null
  assembled: Dims | null
  shipping: Dims | null
}

type AttrRef = { id: string; label: string; slug: string }

type ApiVariantSpec = {
  variant_id: string
  spec: {
    material: AttrRef | null
    color: AttrRef | null
    window_type: AttrRef | null
    grammage_gsm: number | null
    assembled_length_cm: number | null
    assembled_width_cm: number | null
    assembled_height_cm: number | null
    min_quantity: number
    step_quantity: number
    production_days: number | null
  }
  length: number | null
  width: number | null
  height: number | null
}

/** Medidas só valem completas: com um lado faltando não há o que mostrar. */
const toDims = (
  length: number | null,
  width: number | null,
  height: number | null
): Dims | null =>
  length && width && height ? { length, width, height } : null

const toView = ({
  spec,
  length,
  width,
  height,
}: ApiVariantSpec): VariantSpecView => ({
  minQuantity: spec.min_quantity ?? 1,
  stepQuantity: spec.step_quantity ?? 1,
  productionDays: spec.production_days,
  material: spec.material?.label ?? null,
  color: spec.color?.label ?? null,
  windowType: spec.window_type?.label ?? null,
  grammageGsm: spec.grammage_gsm,
  assembled: toDims(
    spec.assembled_length_cm,
    spec.assembled_width_cm,
    spec.assembled_height_cm
  ),
  shipping: toDims(length, width, height),
})

/** Especificação já herdada de cada variante do produto, por id de variante. */
export async function getProductSpecs(
  productId: string
): Promise<Map<string, VariantSpecView>> {
  const { variants } = await sdk.client.fetch<{ variants: ApiVariantSpec[] }>(
    `/store/products/${encodeURIComponent(productId)}/specs`,
    {
      method: "GET",
      headers: { ...(await getAuthHeaders()) },
      next: {
        revalidate: CATALOG_REVALIDATE_SECONDS,
        tags: [
          "product-specs",
          ...((await getCacheOptions("product-specs")).tags ?? []),
        ],
      },
      cache: "force-cache",
    }
  )

  return new Map(
    variants.map((variant) => [variant.variant_id, toView(variant)])
  )
}
