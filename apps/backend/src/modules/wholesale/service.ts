import { container } from "@medusajs/framework"
import { MedusaService } from "@medusajs/framework/utils"
import { recalculateWholesalePricesOnBoot } from "../../lib/wholesale/recalculate-on-boot"
import WholesaleOverride from "./models/wholesale-override"
import WholesaleTier from "./models/wholesale-tier"

class WholesaleModuleService extends MedusaService({
  WholesaleTier,
  WholesaleOverride,
}) {
  /**
   * Ganchos de ciclo de vida que o Medusa chama em cada módulo carregado. O
   * `onApplicationStart` roda em toda subida (`medusa start`, `develop`,
   * `exec`), com workflows, links e subscribers já carregados, antes de o
   * servidor aceitar requisições. É o único ponto do Medusa 2.25 que roda uma
   * vez depois da subida. O recálculo usa o container do app: o do módulo não
   * tem `query` nem os outros módulos.
   */
  __hooks = {
    onApplicationStart: () => recalculateWholesalePricesOnBoot(container),
  }
}

export default WholesaleModuleService
