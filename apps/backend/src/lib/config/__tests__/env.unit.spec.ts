import { validateEnv, EnvError } from "../env"
const base = {
  NODE_ENV: "development", STORE_SLUG: "yespack", STORE_PROFILE_PATH: "x.json",
  DATABASE_URL: "postgres://a@b/c", JWT_SECRET: "j".repeat(32), COOKIE_SECRET: "c".repeat(32),
  STORE_CORS: "http://localhost:8000", ADMIN_CORS: "http://localhost:9000", AUTH_CORS: "http://localhost:9000",
}
const mercadopago = {
  MERCADOPAGO_ACCESS_TOKEN: "token", MERCADOPAGO_WEBHOOK_SECRET: "segredo-do-webhook",
  STORE_PUBLIC_URL: "https://loja.com.br",
}
const s3 = { S3_FILE_BUCKET: "balde", S3_FILE_URL: "https://arquivos.loja.com.br", S3_REGION: "us-east-1" }
const melhorenvio = {
  MELHORENVIO_TOKEN: "token-me", MELHORENVIO_ENVIRONMENT: "sandbox",
  MELHORENVIO_USER_AGENT: "Loja (contato@loja.example)",
}
const email = {
  EMAIL_FROM: "pedidos@yespack.com.br", EMAIL_OWNER_TO: "contato@yespack.com.br",
  SES_REGION: "us-east-1", SES_CONFIGURATION_SET: "yespack",
  ADMIN_PUBLIC_URL: "https://admin.yespack.com.br", BACKEND_PUBLIC_URL: "https://api.yespack.com.br",
}
const profilePath = `${__dirname}/../../../../../../stores/yespack/profile.json`
const prod = {
  ...base, ...mercadopago, ...s3, ...melhorenvio, ...email, STORE_PROFILE_PATH: profilePath, NODE_ENV: "production", REDIS_URL: "redis://r:6379/0",
  STORE_SERVER_SECRET: "s".repeat(32),
}

it("aceita ambiente de desenvolvimento sem redis", () => {
  const e = validateEnv(base)
  expect(e.redisUrl).toBeUndefined(); expect(e.workerMode).toBe("shared"); expect(e.adminDisabled).toBe(false)
})
it("exige DATABASE_URL", () => expect(() => validateEnv({ ...base, DATABASE_URL: undefined })).toThrow(/DATABASE_URL/))
it("exige STORE_PROFILE_PATH", () => expect(() => validateEnv({ ...base, STORE_PROFILE_PATH: "" })).toThrow(/STORE_PROFILE_PATH/))
it("produção exige REDIS_URL", () => expect(() => validateEnv({ ...prod, REDIS_URL: undefined })).toThrow(/REDIS_URL/))
it("produção recusa segredo fraco", () => {
  expect(() => validateEnv({ ...prod, JWT_SECRET: "supersecret" })).toThrow(/JWT_SECRET/)
  expect(() => validateEnv({ ...prod, COOKIE_SECRET: "x".repeat(31) })).toThrow(/COOKIE_SECRET/)
})
it("produção recusa CORS curinga", () => expect(() => validateEnv({ ...prod, STORE_CORS: "*" })).toThrow(EnvError))
it("recusa MEDUSA_WORKER_MODE desconhecido", () => expect(() => validateEnv({ ...base, MEDUSA_WORKER_MODE: "both" })).toThrow(/MEDUSA_WORKER_MODE/))

it("produção aceita ambiente válido", () => {
  expect(validateEnv(prod)).toMatchObject({ nodeEnv: "production", redisUrl: "redis://r:6379/0" })
})
it("produção recusa curinga em qualquer item da lista de CORS", () => {
  for (const name of ["STORE_CORS", "ADMIN_CORS", "AUTH_CORS"]) {
    expect(() => validateEnv({ ...prod, [name]: "https://loja.com.br, *" })).toThrow(new RegExp(name))
  }
})
it("recusa ADMIN_DISABLED que não seja true ou false", () => expect(() => validateEnv({ ...base, ADMIN_DISABLED: "1" })).toThrow(/ADMIN_DISABLED/))
it("não vaza o valor do segredo na mensagem de erro", () => {
  expect(() => validateEnv({ ...prod, JWT_SECRET: "segredo-curto" })).toThrow(
    expect.objectContaining({ message: expect.not.stringContaining("segredo-curto") })
  )
})

it("produção recusa os segredos públicos de exemplo e de teste, que seguem aceitos em desenvolvimento", () => {
  const publicos = [
    "dev-only-jwt-secret-change-me-0000000000",
    "dev-only-cookie-secret-change-me-000000",
    "test-only-jwt-secret-not-for-production-000",
    "um-segredo-longo-qualquer-CHANGE-ME-000000",
  ]
  for (const segredo of publicos) {
    for (const name of ["JWT_SECRET", "COOKIE_SECRET"]) {
      expect(() => validateEnv({ ...prod, [name]: segredo })).toThrow(new RegExp(name))
      expect(() => validateEnv({ ...base, [name]: segredo })).not.toThrow()
    }
  }
})

it("sem nada do Mercado Pago, o desenvolvimento segue sem o provider", () =>
  expect(validateEnv(base).mercadopago).toBeUndefined())

it("com o token, monta a configuração e apara as barras finais da URL da loja", () => {
  expect(validateEnv({ ...base, ...mercadopago, STORE_PUBLIC_URL: "https://loja.com.br//" }).mercadopago).toEqual({
    accessToken: "token", webhookSecret: "segredo-do-webhook", apiUrl: undefined, storeUrl: "https://loja.com.br",
  })
  expect(validateEnv({ ...base, ...mercadopago, MERCADOPAGO_API_URL: "http://127.0.0.1:9877" }).mercadopago?.apiUrl).toBe("http://127.0.0.1:9877")
})

it("token sem segredo ou sem URL da loja é recusado", () => {
  for (const name of ["MERCADOPAGO_WEBHOOK_SECRET", "STORE_PUBLIC_URL"]) {
    expect(() => validateEnv({ ...base, ...mercadopago, [name]: "" })).toThrow(EnvError)
    expect(() => validateEnv({ ...base, ...mercadopago, [name]: "" })).toThrow(new RegExp(name))
  }
})

it("produção exige o Mercado Pago", () => {
  for (const name of Object.keys(mercadopago)) {
    expect(() => validateEnv({ ...prod, [name]: undefined })).toThrow(new RegExp(name))
  }
})

it("exige NODE_ENV", () => {
  for (const value of [undefined, "", "  "]) {
    expect(() => validateEnv({ ...base, NODE_ENV: value })).toThrow("NODE_ENV: é obrigatória")
  }
  expect(() => validateEnv({ ...base, NODE_ENV: "prod" })).toThrow("NODE_ENV: deve ser development, test ou production")
})

it("produção recusa origem de CORS em forma de regex, com ou sem flags", () => {
  for (const name of ["STORE_CORS", "ADMIN_CORS", "AUTH_CORS"]) {
    for (const origin of ["/.*/", "/loja/", "/loja/i", "https://loja.com.br, /vercel/"]) {
      expect(() => validateEnv({ ...prod, [name]: origin })).toThrow(new RegExp(`${name}: .*regex`))
    }
  }
  expect(validateEnv({ ...prod, STORE_CORS: "https://homolog.yespack.com.br" }).storeCors).toBe("https://homolog.yespack.com.br")
  expect(() => validateEnv({ ...base, STORE_CORS: "/loja/" })).not.toThrow()
})

it("produção só aceita a API oficial do Mercado Pago", () => {
  for (const url of ["http://127.0.0.1:9877", "http://api.mercadopago.com", "https://api.mercadopago.com.invalido.com"]) {
    expect(() => validateEnv({ ...prod, MERCADOPAGO_API_URL: url })).toThrow(/MERCADOPAGO_API_URL/)
  }
  expect(() => validateEnv({ ...prod, MERCADOPAGO_API_URL: undefined })).not.toThrow()
  expect(() => validateEnv({ ...prod, MERCADOPAGO_API_URL: "https://api.mercadopago.com" })).not.toThrow()
})

it("produção exige https na URL da loja", () =>
  expect(() => validateEnv({ ...prod, STORE_PUBLIC_URL: "http://homolog.yespack.com.br" }))
    .toThrow("STORE_PUBLIC_URL: precisa ser https"))

it("produção exige as três variáveis do S3", () => {
  for (const name of Object.keys(s3)) {
    expect(() => validateEnv({ ...prod, [name]: undefined })).toThrow(`${name}: é obrigatória em produção`)
  }
})

it("produção exige STORE_SERVER_SECRET forte", () => {
  for (const value of [undefined, "x".repeat(31), "um-segredo-longo-qualquer-change-me-000000"]) {
    expect(() => validateEnv({ ...prod, STORE_SERVER_SECRET: value })).toThrow(/STORE_SERVER_SECRET/)
  }
  expect(validateEnv(prod).storeServerSecret).toBe("s".repeat(32))
  expect(validateEnv(base).storeServerSecret).toBeUndefined()
})

it("FACILE_BUILD=1 pula só as exigências de produção, para o build da imagem", () => {
  const build = {
    ...base, ...mercadopago, NODE_ENV: "production",
    JWT_SECRET: "change-me", COOKIE_SECRET: "change-me", STORE_CORS: "/.*/",
  }
  expect(() => validateEnv({ ...build, FACILE_BUILD: "1" })).not.toThrow()
  expect(() => validateEnv(build)).toThrow(EnvError)
  expect(() => validateEnv({ ...build, FACILE_BUILD: "true" })).toThrow(EnvError)
  // O resto da validação continua valendo.
  expect(() => validateEnv({ ...build, FACILE_BUILD: "1", DATABASE_URL: undefined })).toThrow(/DATABASE_URL/)
  expect(() => validateEnv({ ...build, FACILE_BUILD: "1", STORE_PUBLIC_URL: undefined })).toThrow(/STORE_PUBLIC_URL/)
})

it("arquivos no S3: ausentes sem o bucket, completos com os três", () => {
  expect(validateEnv(base).files).toBeUndefined()
  expect(validateEnv({ ...base, ...s3 }).files).toEqual({
    bucket: "balde", fileUrl: "https://arquivos.loja.com.br", region: "us-east-1",
  })
  for (const name of ["S3_FILE_URL", "S3_REGION"]) {
    expect(() => validateEnv({ ...base, ...s3, [name]: "" })).toThrow(new RegExp(name))
  }
})

/** Os do perfil da yespack. */
const SERVICES = [
  { id: 1, name: "PAC", carrier: "Correios" },
  { id: 2, name: "SEDEX", carrier: "Correios" },
  { id: 3, name: ".Package", carrier: "Jadlog" },
  { id: 4, name: ".Com", carrier: "Jadlog" },
]

const withMelhorEnvio = { ...base, ...melhorenvio, STORE_PROFILE_PATH: profilePath }

it("sem o token do Melhor Envio, o desenvolvimento segue sem o provider", () =>
  expect(validateEnv(base).melhorenvio).toBeNull())

it("com o token, monta a configuração do Melhor Envio com os serviços do perfil", () =>
  expect(validateEnv(withMelhorEnvio).melhorenvio).toEqual({
    token: "token-me", environment: "sandbox", userAgent: "Loja (contato@loja.example)", services: SERVICES,
  }))

it("token sem ambiente ou sem User-Agent é recusado", () => {
  for (const name of ["MELHORENVIO_ENVIRONMENT", "MELHORENVIO_USER_AGENT"]) {
    expect(() => validateEnv({ ...withMelhorEnvio, [name]: "" })).toThrow(EnvError)
    expect(() => validateEnv({ ...withMelhorEnvio, [name]: "" })).toThrow(new RegExp(name))
  }
  expect(() => validateEnv({ ...withMelhorEnvio, MELHORENVIO_ENVIRONMENT: "homolog" })).toThrow(
    "MELHORENVIO_ENVIRONMENT: deve ser sandbox ou production"
  )
})

it("produção exige o Melhor Envio", () => {
  for (const name of Object.keys(melhorenvio)) {
    expect(() => validateEnv({ ...prod, [name]: undefined })).toThrow(new RegExp(name))
  }
})

it("o build da imagem passa sem o Melhor Envio", () => {
  const build = { ...prod, FACILE_BUILD: "1", MELHORENVIO_TOKEN: undefined, MELHORENVIO_ENVIRONMENT: undefined, MELHORENVIO_USER_AGENT: undefined }
  expect(validateEnv(build).melhorenvio).toBeNull()
})

it("sem EMAIL_FROM, email é null", () => expect(validateEnv(base).email).toBeNull())

it("com o e-mail configurado, monta o bloco email", () =>
  expect(validateEnv({ ...base, ...email, SES_ENDPOINT: "http://127.0.0.1:9878" }).email).toEqual({
    from: "pedidos@yespack.com.br", ownerTo: "contato@yespack.com.br", region: "us-east-1",
    configurationSet: "yespack", endpoint: "http://127.0.0.1:9878",
    adminUrl: "https://admin.yespack.com.br", backendUrl: "https://api.yespack.com.br",
  }))

it("com EMAIL_FROM sem SES_REGION, lista \"SES_REGION: é obrigatória com EMAIL_FROM\"", () => {
  for (const name of Object.keys(email).filter((key) => key !== "EMAIL_FROM")) {
    expect(() => validateEnv({ ...base, ...email, [name]: "" })).toThrow(`${name}: é obrigatória com EMAIL_FROM`)
  }
})

it("em produção sem EMAIL_FROM, lista \"EMAIL_FROM: é obrigatória em produção\"", () => {
  for (const name of Object.keys(email)) {
    expect(() => validateEnv({ ...prod, [name]: undefined })).toThrow(`${name}: é obrigatória em produção`)
  }
})

it("EMAIL_FROM com nome ou <> é recusado: o provider monta o \"Yespack <...>\"", () => {
  for (const value of ["Yespack <pedidos@yespack.com.br>", "<pedidos@yespack.com.br>", "pedidos"]) {
    expect(() => validateEnv({ ...base, ...email, EMAIL_FROM: value }))
      .toThrow("EMAIL_FROM: precisa ser só o endereço (pedidos@yespack.com.br)")
  }
})

it("em produção, SES_ENDPOINT é recusado", () =>
  expect(() => validateEnv({ ...prod, SES_ENDPOINT: "http://127.0.0.1:9878" })).toThrow(/SES_ENDPOINT/))

it("em produção, ADMIN_PUBLIC_URL http:// é recusada", () => {
  for (const name of ["ADMIN_PUBLIC_URL", "BACKEND_PUBLIC_URL"]) {
    expect(() => validateEnv({ ...prod, [name]: "http://admin.yespack.com.br" }))
      .toThrow(`${name}: precisa ser https em produção`)
  }
})

it("URLs perdem a barra final", () =>
  expect(validateEnv({
    ...base, ...email,
    ADMIN_PUBLIC_URL: "https://admin.yespack.com.br/", BACKEND_PUBLIC_URL: "https://api.yespack.com.br//",
  }).email).toMatchObject({
    adminUrl: "https://admin.yespack.com.br", backendUrl: "https://api.yespack.com.br",
  }))

it("o build da imagem passa sem o e-mail", () => {
  const semEmail = Object.fromEntries(Object.keys(email).map((key) => [key, undefined]))
  expect(validateEnv({ ...prod, ...semEmail, FACILE_BUILD: "1" }).email).toBeNull()
})

/** Uma loja nova, sem integração nenhuma. */
const bare = {
  ...base, NODE_ENV: "production", REDIS_URL: "redis://r:6379/0", STORE_SERVER_SECRET: "s".repeat(32),
}
const NONE = { payments: false, shipping: false, email: false, files: false }
const ALL = { payments: true, shipping: true, email: true, files: true }

it("sem STORE_FEATURES, todas valem; vazia, nenhuma", () => {
  expect(validateEnv(base).features).toEqual(ALL)
  for (const value of ["", "  "]) {
    expect(validateEnv({ ...base, STORE_FEATURES: value }).features).toEqual(NONE)
  }
  expect(validateEnv({ ...base, STORE_FEATURES: " payments, files ," }).features)
    .toEqual({ ...NONE, payments: true, files: true })
})

it("produção com STORE_FEATURES vazia sobe só com as variáveis base", () => {
  const e = validateEnv({ ...bare, STORE_FEATURES: "" })
  expect(e.features).toEqual(NONE)
  expect(e.mercadopago).toBeUndefined()
  expect(e.melhorenvio).toBeNull()
  expect(e.email).toBeNull()
  expect(e.files).toBeUndefined()
})

it("produção sem STORE_FEATURES continua exigindo tudo", () => {
  for (const name of [...Object.keys(mercadopago), ...Object.keys(melhorenvio), ...Object.keys(email), ...Object.keys(s3)]) {
    expect(() => validateEnv(bare)).toThrow(`${name}: é obrigatória em produção`)
  }
})

it("STORE_FEATURES com valor desconhecido é recusada, também fora de produção", () => {
  for (const env of [base, prod]) {
    expect(() => validateEnv({ ...env, STORE_FEATURES: "payments,foo" })).toThrow(/STORE_FEATURES: .*"foo"/)
  }
})

it("produção exige só as variáveis das integrações declaradas", () => {
  const groups = {
    payments: ["MERCADOPAGO_ACCESS_TOKEN", "MERCADOPAGO_WEBHOOK_SECRET", "STORE_PUBLIC_URL"],
    shipping: Object.keys(melhorenvio),
    email: [...Object.keys(email), "STORE_PUBLIC_URL"],
    files: Object.keys(s3),
  }
  const all = [...new Set(Object.values(groups).flat())]
  for (const [feature, names] of Object.entries(groups)) {
    let message = ""
    try {
      validateEnv({ ...bare, STORE_FEATURES: feature })
    } catch (error) {
      message = (error as Error).message
    }
    expect(all.filter((name) => message.includes(`${name}: é obrigatória em produção`)).sort())
      .toEqual([...names].sort())
  }
})

it("integração não declarada, mas informada, continua validada", () => {
  const none = { ...bare, STORE_FEATURES: "" }
  expect(() => validateEnv({ ...none, MERCADOPAGO_ACCESS_TOKEN: "token" })).toThrow(/MERCADOPAGO_WEBHOOK_SECRET/)
  expect(() => validateEnv({ ...none, ...mercadopago, MERCADOPAGO_API_URL: "http://127.0.0.1:9877" })).toThrow(/MERCADOPAGO_API_URL/)
  expect(() => validateEnv({ ...none, MELHORENVIO_TOKEN: "token-me" })).toThrow(/MELHORENVIO_ENVIRONMENT/)
  expect(() => validateEnv({ ...none, EMAIL_FROM: "pedidos@yespack.com.br" })).toThrow(/SES_REGION/)
  expect(() => validateEnv({ ...none, S3_FILE_BUCKET: "balde" })).toThrow(/S3_FILE_URL/)
  expect(validateEnv({ ...none, ...s3 }).files).toBeDefined()
})

it("sem SENTRY_DSN o Sentry fica desligado", () => {
  expect(validateEnv(base).sentry).toBeNull()
  expect(validateEnv({ ...base, SENTRY_DSN: " " }).sentry).toBeNull()
})
it("com SENTRY_DSN liga o Sentry, em homolog se o ambiente não vier", () => {
  expect(validateEnv({ ...base, SENTRY_DSN: "https://k@o1.ingest.sentry.io/2" }).sentry).toEqual({
    dsn: "https://k@o1.ingest.sentry.io/2",
    environment: "homolog",
  })
  expect(
    validateEnv({ ...base, SENTRY_DSN: "https://k@o1.ingest.sentry.io/2", SENTRY_ENVIRONMENT: "production" })
      .sentry?.environment
  ).toBe("production")
})
