/**
 * Dados de demonstração: garante a configuração da loja pelo perfil e cria os
 * produtos `[FICTÍCIO]`. Idempotente; pode rodar quantas vezes quiser.
 * Recusa rodar com NODE_ENV=production, salvo na homologação
 * (DEMO_SEED_ALLOW_PRODUCTION=homologacao).
 *
 *   pnpm seed:demo
 */
import type { ExecArgs } from "@medusajs/framework/types"
import { validateEnv } from "../lib/config/env"
import { assertDemoSeedAllowed } from "../lib/seed/assert-demo-seed-allowed"
import { seedDemoCatalog } from "../lib/seed/seed-demo-catalog"
import { seedStore } from "../lib/seed/seed-store"
import { assertProfileMatchesEnv, loadStoreProfile } from "../lib/store-profile"

export default async function seedDemoProducts({ container }: ExecArgs) {
  const env = validateEnv(process.env)
  assertDemoSeedAllowed(env.nodeEnv, process.env.DEMO_SEED_ALLOW_PRODUCTION)
  const profile = loadStoreProfile(env.storeProfilePath)
  assertProfileMatchesEnv(profile, env)
  await seedStore(container, profile)
  await seedDemoCatalog(container, profile)
}
