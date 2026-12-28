// Padrões de teste, sem segredos reais: só preenchem o que o ambiente não definiu,
// para o medusa-config carregar sob o jest.
const path = require("path")

process.env.STORE_SLUG ??= "yespack"
process.env.STORE_PROFILE_PATH ??= path.resolve(
  __dirname,
  "../../../stores/yespack/profile.json"
)
process.env.DATABASE_URL ??=
  "postgres://fc:fc_dev_password@localhost:5432/fc_yespack"
process.env.JWT_SECRET ??= "test-only-jwt-secret-not-for-production-000"
process.env.COOKIE_SECRET ??= "test-only-cookie-secret-not-for-production"
process.env.STORE_CORS ??= "http://localhost:8000"
process.env.ADMIN_CORS ??= "http://localhost:9000"
process.env.AUTH_CORS ??= "http://localhost:9000"
// Conexão do Postgres local (infra/docker) usada pelo medusaIntegrationTestRunner
// para criar o banco temporário de teste. Precisa ser "localhost": com outro
// host o runner liga SSL na conexão, e o Postgres local não aceita SSL.
process.env.DB_HOST ??= "localhost"
process.env.DB_PORT ??= "5432"
process.env.DB_USERNAME ??= "fc"
process.env.DB_PASSWORD ??= "fc_dev_password"
