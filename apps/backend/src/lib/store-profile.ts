import { readFileSync } from "fs"
import { resolve } from "path"
import { z } from "zod"
import type { AppEnv } from "./config/env"

const text = z.string().trim().min(1)
const countryCode = text.regex(/^[a-z]{2}$/)

export const StoreProfileSchema = z.strictObject({
  slug: text.regex(/^[a-z0-9-]+$/),
  storeName: text,
  locale: text,
  currency: text.regex(/^[a-z]{3}$/),
  region: z.strictObject({
    name: text,
    countries: z.array(countryCode).min(1),
    automaticTaxes: z.boolean(),
  }),
  salesChannel: z.strictObject({ name: text }),
  stockLocation: z.strictObject({
    name: text,
    address: z.strictObject({ city: text, countryCode }),
  }),
  publishableKeyTitle: text,
  features: z.strictObject({ wholesale: z.boolean() }),
  /**
   * Títulos das opções de produto cujos valores vêm das listas de Atributos
   * (cor e visor). Ausente, nenhuma opção é conferida.
   */
  attributeOptions: z
    .strictObject({ color: text.optional(), window_type: text.optional() })
    .optional(),
  /**
   * Opção de entrega de preço fixo criada pelo seed para permitir fechar
   * pedidos antes da integração de frete. Ausente, nada é criado. O valor é em
   * unidades da moeda (25 = R$ 25,00) e o prazo, em dias úteis.
   */
  testShipping: z
    .strictObject({
      name: text,
      amount: z.number().positive(),
      deliveryDays: z.int().min(1),
    })
    .optional(),
  /**
   * Serviços do Melhor Envio oferecidos pela loja: cada um vira uma opção de
   * entrega. `id` é o do serviço na API.
   */
  shipping: z
    .strictObject({
      melhorEnvio: z
        .strictObject({
          services: z
            .array(
              z.strictObject({
                id: z.int().positive(),
                name: text,
                carrier: text,
              })
            )
            .default([]),
        })
        .optional(),
    })
    .optional(),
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

/** Impede subir uma instância com o perfil de outra loja. */
export function assertProfileMatchesEnv(
  profile: Pick<StoreProfile, "slug">,
  env: Pick<AppEnv, "storeSlug">
): void {
  if (profile.slug !== env.storeSlug) {
    throw new StoreProfileError(
      `O perfil de loja é de "${profile.slug}", mas STORE_SLUG é "${env.storeSlug}". Ajuste STORE_SLUG ou STORE_PROFILE_PATH.`
    )
  }
}

/**
 * Perfil da instância em execução, lido de `STORE_PROFILE_PATH` (o mesmo que o
 * medusa-config valida na subida). Lido a cada chamada para não guardar estado.
 */
export function loadCurrentStoreProfile(): StoreProfile {
  return loadStoreProfile(process.env.STORE_PROFILE_PATH)
}
