import type { MedusaContainer } from "@medusajs/framework/types"
import { validateEnv } from "../lib/config/env"
import { seedStore } from "../lib/seed/seed-store"
import { loadStoreProfile } from "../lib/store-profile"

/**
 * Roda uma vez, em `medusa db:migrate`: configura a loja a partir do perfil
 * (STORE_PROFILE_PATH). Uma loja nova = um perfil novo + este mesmo código.
 */
export default async function initialDataSeed({
  container,
}: {
  container: MedusaContainer
}) {
  const env = validateEnv(process.env)
  await seedStore(container, loadStoreProfile(env.storeProfilePath))
}
