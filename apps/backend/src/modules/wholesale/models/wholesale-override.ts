import { model } from "@medusajs/framework/utils"

/**
 * Preço fixo de uma variante numa faixa, identificada pelo `min_quantity` da
 * faixa. Se a faixa deixar de existir, a sobrescrita fica órfã.
 */
const WholesaleOverride = model
  .define("wholesale_override", {
    id: model.id({ prefix: "wover" }).primaryKey(),
    variant_id: model.text(),
    tier_min_quantity: model.number(),
    unit_amount: model.bigNumber(),
  })
  .indexes([{ on: ["variant_id", "tier_min_quantity"], unique: true }])

export default WholesaleOverride
