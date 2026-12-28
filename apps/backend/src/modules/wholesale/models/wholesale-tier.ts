import { model } from "@medusajs/framework/utils"

/** Faixa padrão da loja. `max_quantity` null: faixa aberta (só a última). */
const WholesaleTier = model
  .define("wholesale_tier", {
    id: model.id({ prefix: "wtier" }).primaryKey(),
    min_quantity: model.number(),
    max_quantity: model.number().nullable(),
    discount_percent: model.float(),
  })
  .indexes([{ on: ["min_quantity"], unique: true }])

export default WholesaleTier
