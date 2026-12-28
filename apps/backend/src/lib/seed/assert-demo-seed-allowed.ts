import { MedusaError } from "@medusajs/framework/utils"
import type { AppEnv } from "../config/env"

/**
 * Os produtos de demonstração são publicados e, com pagamentos ativos, poderiam
 * ser comprados: nunca entram em produção.
 */
export function assertDemoSeedAllowed(nodeEnv: AppEnv["nodeEnv"]): void {
  if (nodeEnv === "production") {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "seed:demo recusado: NODE_ENV=production. O seed de demonstração publica produtos fictícios e só pode rodar em desenvolvimento ou teste."
    )
  }
}
