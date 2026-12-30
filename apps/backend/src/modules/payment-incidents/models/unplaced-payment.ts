import { model } from "@medusajs/framework/utils"

/**
 * Pagamento aprovado no Mercado Pago que não virou pedido ("Pagamentos sem
 * pedido"). O dono estorna no painel do MP ou fala com o cliente.
 */
const UnplacedPayment = model
  .define("unplaced_payment", {
    id: model.id({ prefix: "unpay" }).primaryKey(),
    mp_order_id: model.text(),
    cart_id: model.text(),
    /** Valor-base pago, em reais. */
    amount: model.bigNumber(),
    reason: model.text(),
    resolved_at: model.dateTime().nullable(),
    /** Última tentativa de criar o pedido (o job tenta de novo, devagar). */
    last_attempt_at: model.dateTime().nullable(),
  })
  .indexes([
    { on: ["mp_order_id"], unique: true, where: "deleted_at IS NULL" },
    { on: ["cart_id"] },
  ])

export default UnplacedPayment
