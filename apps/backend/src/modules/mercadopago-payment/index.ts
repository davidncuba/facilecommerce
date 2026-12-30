import { ModuleProvider, Modules } from "@medusajs/framework/utils"
import MercadoPagoPaymentProviderService from "./service"

/** `pp_<identifier do serviço>_<id do registro em buildModules>`. */
export const MERCADOPAGO_PROVIDER_ID = "pp_mercadopago_mercadopago"

export default ModuleProvider(Modules.PAYMENT, {
  services: [MercadoPagoPaymentProviderService],
})
