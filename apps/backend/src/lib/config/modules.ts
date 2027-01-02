import type { AppEnv } from "./env"
import { searchLanguage } from "../search/language"
import { loadStoreProfile, mercadoPagoBrand } from "../store-profile"

type ModuleConfig = { resolve: string; options?: Record<string, unknown> }

/** Módulos próprios da plataforma, registrados com ou sem Redis. */
const customModules: ModuleConfig[] = [
  { resolve: "./src/modules/product-specs" },
  { resolve: "./src/modules/wholesale" },
  { resolve: "./src/modules/custom-quote" },
  { resolve: "./src/modules/payment-incidents" },
  { resolve: "./src/modules/free-shipping" },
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
const paymentModules = (env: AppEnv): ModuleConfig[] => {
  const { mercadopago } = env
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
            options: {
              accessToken,
              webhookSecret,
              apiUrl,
              storeUrl,
              brand: mercadoPagoBrand(loadStoreProfile(env.storeProfilePath)),
            },
          },
        ],
      },
    },
  ]
}

/**
 * Sem o Melhor Envio, fica o fulfillment padrão do `defineConfig`. Declarado, o
 * módulo substitui o padrão: o provider `manual` precisa vir junto.
 */
const fulfillmentModules = ({ melhorenvio }: AppEnv): ModuleConfig[] => {
  if (!melhorenvio) {
    return []
  }
  const { token, environment, userAgent, services } = melhorenvio
  return [
    {
      resolve: "@medusajs/medusa/fulfillment",
      options: {
        providers: [
          { resolve: "@medusajs/medusa/fulfillment-manual", id: "manual" },
          {
            resolve: "./src/modules/melhorenvio-fulfillment",
            id: "melhorenvio",
            options: { token, environment, userAgent, services },
          },
        ],
      },
    },
  ]
}

/**
 * Sem S3, fica o provider local padrão do `defineConfig`. A credencial vem do
 * papel da instância.
 */
const fileModules = ({ files }: AppEnv): ModuleConfig[] => {
  if (!files) {
    return []
  }
  const { bucket, fileUrl, region } = files
  return [
    {
      resolve: "@medusajs/medusa/file",
      options: {
        providers: [
          {
            resolve: "@medusajs/medusa/file-s3",
            id: "s3",
            options: {
              bucket,
              file_url: fileUrl,
              region,
              authentication_method: "s3-iam-role",
              // O balde usa BucketOwnerEnforced, que recusa envio com ACL. A
              // leitura pública vem da política do balde.
              acl: false,
            },
          },
        ],
      },
    },
  ]
}

/**
 * Declarado, o módulo substitui o padrão do `defineConfig`: o provider local
 * continua no canal "feed" (avisos de importação e exportação no admin) e, sem
 * o SES fora de produção, atende também o "email", só escrevendo no log. Em
 * produção sem o SES, ninguém atende o "email": o local escreveria no log o
 * endereço e os dados do cliente, e o `sendOrderEmail` já pula antes. Cada
 * canal aceita um provider só.
 */
const notificationModule = ({ email, nodeEnv }: AppEnv): ModuleConfig => {
  const localEmail = !email && nodeEnv !== "production"
  const local = {
    resolve: "@medusajs/medusa/notification-local",
    id: "local",
    options: { channels: localEmail ? ["feed", "email"] : ["feed"] },
  }
  const providers: ModuleConfig["options"][] = [local]
  if (email) {
    const { from, region, configurationSet, endpoint } = email
    providers.push({
      resolve: "./src/modules/ses-notification",
      id: "ses",
      options: {
        channels: ["email"],
        from,
        region,
        configurationSet,
        endpoint,
      },
    })
  }
  return { resolve: "@medusajs/medusa/notification", options: { providers } }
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
    ...fulfillmentModules(env),
    ...fileModules(env),
    notificationModule(env),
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
