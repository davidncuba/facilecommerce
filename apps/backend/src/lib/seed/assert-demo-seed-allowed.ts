import { MedusaError } from "@medusajs/framework/utils"
import type { AppEnv } from "../config/env"

/** Único valor de `DEMO_SEED_ALLOW_PRODUCTION` que libera o seed. */
const HOMOLOGATION = "homologacao"

/**
 * Os produtos de demonstração são publicados e, com pagamentos ativos, poderiam
 * ser comprados: em produção, só entram no ambiente de homologação.
 */
export function assertDemoSeedAllowed(
  nodeEnv: AppEnv["nodeEnv"],
  allowProduction?: string
): void {
  if (nodeEnv === "production" && allowProduction !== HOMOLOGATION) {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      `seed:demo recusado: NODE_ENV=production. O seed de demonstração publica produtos fictícios; em produção só roda na homologação, com DEMO_SEED_ALLOW_PRODUCTION=${HOMOLOGATION}.`
    )
  }
}
