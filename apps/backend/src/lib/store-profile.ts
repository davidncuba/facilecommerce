import { readFileSync } from "fs"
import { resolve } from "path"
import { z } from "zod"

export const StoreProfileSchema = z.object({
  slug: z.string().regex(/^[a-z0-9-]+$/),
  storeName: z.string(),
  locale: z.string(),
  currency: z.string().regex(/^[a-z]{3}$/),
  region: z.object({
    name: z.string(),
    countries: z.array(z.string().regex(/^[a-z]{2}$/)).min(1),
    automaticTaxes: z.boolean(),
  }),
  salesChannel: z.object({ name: z.string() }),
  stockLocation: z.object({
    name: z.string(),
    address: z.object({ city: z.string(), countryCode: z.string() }),
  }),
  publishableKeyTitle: z.string(),
  features: z.object({ wholesale: z.boolean() }),
})

export type StoreProfile = z.infer<typeof StoreProfileSchema>

export class StoreProfileError extends Error {
  name = "StoreProfileError"
}

const reason = (error: unknown) =>
  error instanceof Error ? error.message : String(error)

/** Caminhos relativos são resolvidos a partir de `process.cwd()`. */
export function loadStoreProfile(path: string | undefined): StoreProfile {
  if (!path) {
    throw new StoreProfileError(
      "Perfil de loja não informado: defina STORE_PROFILE_PATH com o caminho do profile.json."
    )
  }

  const file = resolve(path)

  let content: string
  try {
    content = readFileSync(file, "utf-8")
  } catch (error) {
    throw new StoreProfileError(
      `Não foi possível ler o perfil de loja em ${file}: ${reason(error)}`
    )
  }

  let data: unknown
  try {
    data = JSON.parse(content)
  } catch (error) {
    throw new StoreProfileError(
      `JSON inválido no perfil de loja em ${file}: ${reason(error)}`
    )
  }

  const result = StoreProfileSchema.safeParse(data, {
    error: z.locales.pt().localeError,
  })
  if (!result.success) {
    const issues = result.error.issues
      .map((issue) => `- ${issue.path.join(".") || "(raiz)"}: ${issue.message}`)
      .join("\n")
    throw new StoreProfileError(`Perfil de loja inválido em ${file}:\n${issues}`)
  }

  return result.data
}
