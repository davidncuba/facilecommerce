/**
 * Imprime, sozinha numa linha, a chave publicável da loja: a que tem o título
 * `publishableKeyTitle` do perfil. Usado pelo CI para o build da loja.
 *
 *   pnpm exec medusa exec ./src/scripts/print-publishable-key.ts
 */
import type { ExecArgs } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"
import { validateEnv } from "../lib/config/env"
import { assertProfileMatchesEnv, loadStoreProfile } from "../lib/store-profile"

export default async function printPublishableKey({ container }: ExecArgs) {
  const env = validateEnv(process.env)
  const profile = loadStoreProfile(env.storeProfilePath)
  assertProfileMatchesEnv(profile, env)
  const { publishableKeyTitle } = profile
  const query = container.resolve(ContainerRegistrationKeys.QUERY)

  const {
    data: [key],
  } = await query.graph({
    entity: "api_key",
    fields: ["token"],
    filters: { title: publishableKeyTitle, type: "publishable" },
  })
  if (!key) {
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      `Chave publicável "${publishableKeyTitle}" não encontrada. Rode "medusa db:migrate" antes.`
    )
  }

  process.stdout.write(`${key.token}\n`)
}
