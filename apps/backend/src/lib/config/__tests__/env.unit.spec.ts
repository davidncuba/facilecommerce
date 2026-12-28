import { validateEnv, EnvError } from "../env"
const base = {
  NODE_ENV: "development", STORE_SLUG: "yespack", STORE_PROFILE_PATH: "x.json",
  DATABASE_URL: "postgres://a@b/c", JWT_SECRET: "j".repeat(32), COOKIE_SECRET: "c".repeat(32),
  STORE_CORS: "http://localhost:8000", ADMIN_CORS: "http://localhost:9000", AUTH_CORS: "http://localhost:9000",
}
const prod = { ...base, NODE_ENV: "production", REDIS_URL: "redis://r:6379/0" }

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
