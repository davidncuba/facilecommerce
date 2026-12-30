import { model } from "@medusajs/framework/utils"

/**
 * Variante com `allow_backorder` ligado por uma reconciliação, gravada antes
 * de ligar. Se o processo cair na janela, o job desliga e apaga a linha.
 */
const BackorderHold = model
  .define("backorder_hold", {
    id: model.id({ prefix: "bohold" }).primaryKey(),
    cart_id: model.text(),
    variant_id: model.text(),
  })
  .indexes([{ on: ["cart_id"] }])

export default BackorderHold
