import type { AppEnv } from "./env"
import { searchLanguage } from "../search/language"
import { loadStoreProfile } from "../store-profile"

type ModuleConfig = { resolve: string; options?: Record<string, unknown> }

/** Módulos próprios da plataforma, registrados com ou sem Redis. */
const customModules: ModuleConfig[] = [
  { resolve: "./src/modules/product-specs" },
  { resolve: "./src/modules/wholesale" },
  { resolve: "./src/modules/custom-quote" },
  { resolve: "./src/modules/payment-incidents" },
]

/**
 * Substitui o Search padrão do `defineConfig` (mesmo provider e engine) para
 * indexar na língua da loja.
 */
const searchModule = (env: AppEnv): ModuleConfig => ({
  resolve: "@medusajs/medusa/search",
  options: {
    providers: [
      {
        resolve: "@medusajs/medusa/search-postgres",
        id: "postgres",
        options: {
          engine: "native",
          language: searchLanguage(loadStoreProfile(env.storeProfilePath).locale),
        },
      },
    ],
  },
})

/** O provider só é registrado com o Mercado Pago configurado. */
const paymentModules = ({ mercadopago }: AppEnv): ModuleConfig[] => {
  if (!mercadopago) {
    return []
  }
  const { accessToken, webhookSecret, apiUrl, storeUrl } = mercadopago
  return [
    {
      resolve: "@medusajs/medusa/payment",
      options: {
        providers: [
          {
            resolve: "./src/modules/mercadopago-payment",
            id: "mercadopago",
            options: { accessToken, webhookSecret, apiUrl, storeUrl },
          },
        ],
      },
    },
  ]
}

/**
 * Sem Redis, `defineConfig` já registra as versões em memória. Com Redis, cada
 * entrada de infraestrutura abaixo substitui o módulo padrão de mesma chave.
 */
export function buildModules(env: AppEnv): ModuleConfig[] {
  const { redisUrl } = env
  const modules = [
    ...customModules,
    searchModule(env),
    ...paymentModules(env),
  ]
  if (!redisUrl) {
    return modules
  }

  return [
    ...modules,
    {
      resolve: "@medusajs/medusa/event-bus-redis",
      options: { redisUrl },
    },
    {
      resolve: "@medusajs/medusa/workflow-engine-redis",
      options: { redis: { redisUrl } },
    },
    {
      resolve: "@medusajs/medusa/locking",
      options: {
        providers: [
          {
            resolve: "@medusajs/medusa/locking-redis",
            id: "locking-redis",
            is_default: true,
            options: { redisUrl },
          },
        ],
      },
    },
    {
      resolve: "@medusajs/medusa/caching",
      options: {
        providers: [
          {
            resolve: "@medusajs/medusa/caching-redis",
            id: "caching-redis",
            is_default: true,
            options: { redisUrl },
          },
        ],
      },
    },
  ]
}
