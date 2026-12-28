import { model } from "@medusajs/framework/utils"
import { ATTRIBUTE_KINDS, ATTRIBUTE_STATUSES } from "../validation"

const AttributeValue = model
  .define("attribute_value", {
    id: model.id({ prefix: "attrval" }).primaryKey(),
    kind: model.enum([...ATTRIBUTE_KINDS]),
    slug: model.text(),
    label: model.text(),
    status: model.enum([...ATTRIBUTE_STATUSES]).default("active"),
  })
  .indexes([{ on: ["kind", "slug"], unique: true }])

export default AttributeValue
