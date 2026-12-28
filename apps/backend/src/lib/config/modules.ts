import type { AppEnv } from "./env"

type ModuleConfig = { resolve: string; options?: Record<string, unknown> }

/**
 * Sem Redis, `defineConfig` já registra as versões em memória. Com Redis, cada
 * entrada abaixo substitui o módulo padrão de mesma chave.
 */
export function buildModules(env: AppEnv): ModuleConfig[] {
  const { redisUrl } = env
  if (!redisUrl) {
    return []
  }

  return [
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
