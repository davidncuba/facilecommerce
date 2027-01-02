import { buildModules } from "../modules"
import { validateEnv } from "../env"
const env = (extra = {}) => validateEnv({ NODE_ENV: "development", STORE_SLUG: "yespack",
  STORE_PROFILE_PATH: `${__dirname}/../../../../../../stores/yespack/profile.json`,
  DATABASE_URL: "postgres://a@b/c", JWT_SECRET: "j".repeat(32), COOKIE_SECRET: "c".repeat(32),
  STORE_CORS: "a", ADMIN_CORS: "a", AUTH_CORS: "a", ...extra })

const searchModule = {
  resolve: "@medusajs/medusa/search",
  options: {
    providers: [
      {
        resolve: "@medusajs/medusa/search-postgres",
        id: "postgres",
        options: { engine: "native", language: "portuguese" },
      },
    ],
  },
}

const notificationModule = (providers: unknown[]) => ({
  resolve: "@medusajs/medusa/notification",
  options: { providers },
})
/** O canal "feed" é o dos avisos do admin (importação e exportação). */
const localProvider = (channels: string[]) => ({
  resolve: "@medusajs/medusa/notification-local",
  id: "local",
  options: { channels },
})

it("sem redis registra os módulos próprios e a busca em português", () =>
  expect(buildModules(env())).toEqual([
    { resolve: "./src/modules/product-specs" },
    { resolve: "./src/modules/wholesale" },
    { resolve: "./src/modules/custom-quote" },
    { resolve: "./src/modules/payment-incidents" },
    { resolve: "./src/modules/free-shipping" },
    searchModule,
    notificationModule([localProvider(["feed", "email"])]),
  ]))
it("com redis registra a busca em português", () =>
  expect(buildModules(env({ REDIS_URL: "redis://r:6379/0" }))).toContainEqual(searchModule))
it("com redis mantém os módulos próprios", () => {
  expect(buildModules(env({ REDIS_URL: "redis://r:6379/0" }))).toEqual(expect.arrayContaining(buildModules(env())))
})
it("com redis registra event bus, workflow engine e locking em redis", () => {
  const resolves = JSON.stringify(buildModules(env({ REDIS_URL: "redis://r:6379/0" })))
  expect(resolves).toContain("@medusajs/medusa/event-bus-redis")
  expect(resolves).toContain("@medusajs/medusa/workflow-engine-redis")
  expect(resolves).toContain("@medusajs/medusa/locking-redis")
  expect(resolves).toContain("redis://r:6379/0")
})
it("com redis registra o provider de cache em redis", () => {
  expect(JSON.stringify(buildModules(env({ REDIS_URL: "redis://r:6379/0" })))).toContain("@medusajs/medusa/caching-redis")
})

const mercadopago = {
  MERCADOPAGO_ACCESS_TOKEN: "token", MERCADOPAGO_WEBHOOK_SECRET: "segredo",
  STORE_PUBLIC_URL: "http://localhost:8100",
}
const paymentModule = {
  resolve: "@medusajs/medusa/payment",
  options: {
    providers: [
      {
        resolve: "./src/modules/mercadopago-payment",
        id: "mercadopago",
        options: { accessToken: "token", webhookSecret: "segredo", apiUrl: undefined, storeUrl: "http://localhost:8100", brand: { itemTitle: "Pedido Yespack", categoryId: "others", statementDescriptor: "YESPACK" } },
      },
    ],
  },
}

it("registra o provider do Mercado Pago só quando configurado, com e sem redis", () => {
  expect(buildModules(env(mercadopago))).toContainEqual(paymentModule)
  expect(buildModules(env({ ...mercadopago, REDIS_URL: "redis://r:6379/0" }))).toContainEqual(paymentModule)
  expect(JSON.stringify(buildModules(env()))).not.toContain("mercadopago")
})

const s3 = { S3_FILE_BUCKET: "balde", S3_FILE_URL: "https://arquivos.loja.com.br", S3_REGION: "us-east-1" }

it("com S3, registra o módulo de arquivos com a credencial da instância", () =>
  expect(buildModules(env(s3))).toContainEqual({
    resolve: "@medusajs/medusa/file",
    options: {
      providers: [
        {
          resolve: "@medusajs/medusa/file-s3",
          id: "s3",
          options: {
            bucket: "balde",
            file_url: "https://arquivos.loja.com.br",
            region: "us-east-1",
            authentication_method: "s3-iam-role",
            // O balde não aceita ACL (BucketOwnerEnforced).
            acl: false,
          },
        },
      ],
    },
  }))

it("sem S3, não mexe no módulo de arquivos", () =>
  expect(buildModules(env()).map((m) => m.resolve)).not.toContain("@medusajs/medusa/file"))

/** Os do perfil da yespack. */
const SERVICES = [
  { id: 1, name: "PAC", carrier: "Correios" },
  { id: 2, name: "SEDEX", carrier: "Correios" },
  { id: 3, name: ".Package", carrier: "Jadlog" },
  { id: 4, name: ".Com", carrier: "Jadlog" },
]

it("com o Melhor Envio, declara o fulfillment com o manual e o melhorenvio", () => {
  const extra = {
    MELHORENVIO_TOKEN: "token-me", MELHORENVIO_ENVIRONMENT: "sandbox", MELHORENVIO_USER_AGENT: "Loja",
  }
  expect(buildModules(env(extra))).toContainEqual({
    resolve: "@medusajs/medusa/fulfillment",
    options: {
      providers: [
        { resolve: "@medusajs/medusa/fulfillment-manual", id: "manual" },
        {
          resolve: "./src/modules/melhorenvio-fulfillment",
          id: "melhorenvio",
          options: { token: "token-me", environment: "sandbox", userAgent: "Loja", services: SERVICES },
        },
      ],
    },
  })
})

it("sem o Melhor Envio, não declara o módulo de fulfillment", () =>
  expect(buildModules(env()).map((m) => m.resolve)).not.toContain("@medusajs/medusa/fulfillment"))

const email = {
  EMAIL_FROM: "pedidos@yespack.com.br", EMAIL_OWNER_TO: "contato@yespack.com.br",
  SES_REGION: "us-east-1", SES_CONFIGURATION_SET: "yespack",
  ADMIN_PUBLIC_URL: "https://admin.yespack.com.br", BACKEND_PUBLIC_URL: "https://api.yespack.com.br",
}

it("com email, registra o provider ses no canal email e mantém o local no feed", () =>
  expect(buildModules(env({ ...email, SES_ENDPOINT: "http://127.0.0.1:9878" }))).toContainEqual(
    notificationModule([
      localProvider(["feed"]),
      {
        resolve: "./src/modules/ses-notification",
        id: "ses",
        options: {
          channels: ["email"],
          from: "pedidos@yespack.com.br",
          region: "us-east-1",
          configurationSet: "yespack",
          endpoint: "http://127.0.0.1:9878",
        },
      },
    ])
  ))

it("sem email, o provider local atende o canal email", () =>
  expect(buildModules(env())).toContainEqual(
    notificationModule([localProvider(["feed", "email"])])
  ))

// Sem o canal email, o envio é pulado antes (send-order-email): o provider
// local escreveria no log o endereço e os dados do cliente.
it("em produção sem email, nenhum provider atende o canal email", () =>
  expect(
    buildModules(env({
      NODE_ENV: "production", STORE_FEATURES: "", REDIS_URL: "redis://r:6379/0",
      STORE_SERVER_SECRET: "s".repeat(32),
    }))
  ).toContainEqual(notificationModule([localProvider(["feed"])])))
