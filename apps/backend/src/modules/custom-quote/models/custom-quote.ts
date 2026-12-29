import { model } from "@medusajs/framework/utils"
import { QUOTE_PURPOSES, QUOTE_STATUSES } from "../validation"

/** Pedido de orçamento de caixa personalizada enviado pela loja. */
const CustomQuote = model.define("custom_quote", {
  id: model.id({ prefix: "cquote" }).primaryKey(),
  name: model.text(),
  phone: model.text(),
  email: model.text(),
  company: model.text().nullable(),
  purpose: model.enum([...QUOTE_PURPOSES]).nullable(),
  approx_measure: model.text().nullable(),
  quantity: model.number(),
  with_brand: model.boolean().nullable(),
  desired_date: model.dateTime().nullable(),
  message: model.text().nullable(),
  status: model.enum([...QUOTE_STATUSES]).default("novo"),
})

export default CustomQuote
