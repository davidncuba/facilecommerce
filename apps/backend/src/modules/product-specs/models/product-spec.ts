import { model } from "@medusajs/framework/utils"
import AttributeValue from "./attribute-value"

// Todos os campos são nullable para a herança variante -> produto funcionar.
const ProductSpec = model.define("product_spec", {
  id: model.id({ prefix: "pspec" }).primaryKey(),
  material: model.belongsTo(() => AttributeValue).nullable(),
  color: model.belongsTo(() => AttributeValue).nullable(),
  window_type: model.belongsTo(() => AttributeValue).nullable(),
  grammage_gsm: model.number().nullable(),
  assembled_length_cm: model.float().nullable(),
  assembled_width_cm: model.float().nullable(),
  assembled_height_cm: model.float().nullable(),
  min_quantity: model.number().nullable(),
  step_quantity: model.number().nullable(),
  production_days: model.number().nullable(),
})

export default ProductSpec
