import { ModuleProvider, Modules } from "@medusajs/framework/utils"
import MelhorEnvioFulfillmentProviderService from "./service"

/** `<identifier do serviço>_<id do registro em buildModules>`. */
export const MELHORENVIO_PROVIDER_ID = "melhorenvio_melhorenvio"

export default ModuleProvider(Modules.FULFILLMENT, {
  services: [MelhorEnvioFulfillmentProviderService],
})
