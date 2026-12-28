import { MedusaService } from "@medusajs/framework/utils"
import WholesaleOverride from "./models/wholesale-override"
import WholesaleTier from "./models/wholesale-tier"

class WholesaleModuleService extends MedusaService({
  WholesaleTier,
  WholesaleOverride,
}) {}

export default WholesaleModuleService
