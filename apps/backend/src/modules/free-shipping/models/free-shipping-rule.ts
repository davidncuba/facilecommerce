import { model } from "@medusajs/framework/utils"

/** A regra de frete grátis da loja: um registro só por instalação. */
const FreeShippingRule = model.define("free_shipping_rule", {
  id: model.id({ prefix: "fsrule" }).primaryKey(),
  enabled: model.boolean(),
  min_subtotal: model.bigNumber().nullable(),
  starts_on: model.text().nullable(),
  ends_on: model.text().nullable(),
  // Lista de UFs.
  states: model.json(),
})

export default FreeShippingRule
