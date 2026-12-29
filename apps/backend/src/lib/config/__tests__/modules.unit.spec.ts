import { buildModules } from "../modules"
import { validateEnv } from "../env"
const env = (extra = {}) => validateEnv({ NODE_ENV: "development", STORE_SLUG: "yespack", STORE_PROFILE_PATH: "x.json",
  DATABASE_URL: "postgres://a@b/c", JWT_SECRET: "j".repeat(32), COOKIE_SECRET: "c".repeat(32),
  STORE_CORS: "a", ADMIN_CORS: "a", AUTH_CORS: "a", ...extra })

it("sem redis registra só os módulos próprios", () =>
  expect(buildModules(env())).toEqual([
    { resolve: "./src/modules/product-specs" },
    { resolve: "./src/modules/wholesale" },
    { resolve: "./src/modules/custom-quote" },
  ]))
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
