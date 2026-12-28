/**
 * Dados de demonstração: garante a configuração da loja pelo perfil e cria os
 * produtos `[FICTÍCIO]`. Idempotente; pode rodar quantas vezes quiser.
 *
 *   pnpm seed:demo
 */
import type { ExecArgs } from "@medusajs/framework/types"
import { validateEnv } from "../lib/config/env"
import { seedDemoCatalog } from "../lib/seed/seed-demo-catalog"
import { seedStore } from "../lib/seed/seed-store"
import { loadStoreProfile } from "../lib/store-profile"

export default async function seedDemoProducts({ container }: ExecArgs) {
  const env = validateEnv(process.env)
  const profile = loadStoreProfile(env.storeProfilePath)
  await seedStore(container, profile)
  await seedDemoCatalog(container, profile)
}
