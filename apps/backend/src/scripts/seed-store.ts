/**
 * Configura a loja pelo perfil (canal, chave publicável, região, estoque), sem
 * produtos de demonstração, e imprime os pagamentos da região. Idempotente; pode
 * rodar em produção.
 *
 *   pnpm run seed:store
 */
import type { ExecArgs } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { validateEnv } from "../lib/config/env"
import { seedStore } from "../lib/seed/seed-store"
import { assertProfileMatchesEnv, loadStoreProfile } from "../lib/store-profile"

export default async function seedStoreScript({ container }: ExecArgs) {
  const env = validateEnv(process.env)
  const profile = loadStoreProfile(env.storeProfilePath)
  assertProfileMatchesEnv(profile, env)
  const { regionId } = await seedStore(container, profile)

  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const {
    data: [region],
  } = await query.graph({
    entity: "region",
    fields: ["payment_providers.id"],
    filters: { id: regionId },
  })
  const providers = (region.payment_providers ?? []).flatMap(
    (provider: { id: string } | null | undefined) =>
      provider ? [provider.id] : []
  )
  process.stdout.write(`Pagamentos da região: ${providers.join(", ")}\n`)
}
