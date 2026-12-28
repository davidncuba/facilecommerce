import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { loadOverrides, loadTiers } from "../../../../lib/wholesale/load"
import type { OverridesQuery } from "../../../../modules/wholesale/validation"

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const { orphaned } = req.validatedQuery as OverridesQuery
  const tiers = new Set(
    (await loadTiers(req.scope)).map((tier) => tier.min_quantity)
  )
  // Sobrescritas de variantes excluídas ficam de fora (apagadas ao salvar).
  const { overrides, variants } = await loadOverrides(req.scope)

  res.json({
    overrides: overrides
      .map((override) => {
        const variant = variants.get(override.variant_id)!
        return {
          variant_id: override.variant_id,
          variant_title: variant.title,
          product_id: variant.product_id,
          product_title: variant.product_title,
          tier_min_quantity: override.tier_min_quantity,
          unit_amount: override.unit_amount,
          orphaned: !tiers.has(override.tier_min_quantity),
        }
      })
      .filter((row) => !orphaned || row.orphaned === (orphaned === "true"))
      .sort(
        (a, b) =>
          a.product_title.localeCompare(b.product_title) ||
          a.variant_title.localeCompare(b.variant_title) ||
          a.tier_min_quantity - b.tier_min_quantity
      ),
  })
}
