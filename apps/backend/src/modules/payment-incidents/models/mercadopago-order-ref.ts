import { model } from "@medusajs/framework/utils"

/**
 * Toda Order do MP que entrou numa sessão de pagamento, com o carrinho dela.
 * O core apaga a sessão (de verdade, sem `deleted_at`) quando o total do
 * carrinho muda ou quando outra sessão é criada; uma Order já paga nessa hora
 * só seria achada pelo webhook. O job lê estas linhas por 48 h.
 */
const MercadoPagoOrderRef = model
  .define("mercadopago_order_ref", {
    id: model.id({ prefix: "mporef" }).primaryKey(),
    mp_order_id: model.text(),
    cart_id: model.text(),
    /** Última consulta do job: as nunca consultadas vêm primeiro, depois as mais antigas. */
    checked_at: model.dateTime().nullable(),
    /** A Order já tem destino (pedido, marca ou incidente): o job não lê mais. */
    resolved_at: model.dateTime().nullable(),
  })
  .indexes([
    { on: ["mp_order_id"], unique: true, where: "deleted_at IS NULL" },
    { on: ["cart_id"] },
  ])

export default MercadoPagoOrderRef
