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
const prod = { ...base, ...mercadopago, NODE_ENV: "production", REDIS_URL: "redis://r:6379/0" }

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
