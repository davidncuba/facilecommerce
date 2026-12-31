// Padrões de teste, sem segredos reais: só preenchem o que o ambiente não definiu,
// para o medusa-config carregar sob o jest.
const path = require("path")

process.env.NODE_ENV ??= "test"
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

// Mercado Pago de mentira: os testes de integração sobem um servidor falso em
// MERCADOPAGO_API_URL. Atribuição direta, para o .env local nunca levar um
// teste à API de verdade.
process.env.MERCADOPAGO_ACCESS_TOKEN = "test-only-mp-token"
process.env.MERCADOPAGO_WEBHOOK_SECRET = "test-only-mp-secret"
process.env.MERCADOPAGO_API_URL = "http://127.0.0.1:9877"
process.env.STORE_PUBLIC_URL = "http://localhost:8100"
// O job agendado não roda nos testes: uma rodada a cada 2 min mexeria nos
// carrinhos (e no allow_backorder) enquanto os specs conferem. Os specs chamam
// runReconcileMercadoPago direto.
process.env.MERCADOPAGO_RECONCILE_JOB = "off"

// Melhor Envio de mentira: os testes de integração simulam o `fetch`. Atribuição
// direta pelo mesmo motivo do Mercado Pago.
process.env.MELHORENVIO_TOKEN = "test-only-melhorenvio-token"
process.env.MELHORENVIO_ENVIRONMENT = "sandbox"
process.env.MELHORENVIO_USER_AGENT = "facilecommerce-testes (dev@example.com)"

// SES de mentira: a suíte http sobe um servidor falso em SES_ENDPOINT
// (global-setup.js). Atribuição direta pelo mesmo motivo do Mercado Pago. As
// credenciais são fictícias: só para o SDK assinar o pedido ao servidor falso.
process.env.EMAIL_FROM = "pedidos@yespack.com.br"
process.env.EMAIL_OWNER_TO = "contato@yespack.com.br"
process.env.SES_REGION = "us-east-1"
process.env.SES_CONFIGURATION_SET = "test"
process.env.SES_ENDPOINT = "http://127.0.0.1:9878"
process.env.ADMIN_PUBLIC_URL = "https://admin.test"
process.env.BACKEND_PUBLIC_URL = "https://api.test"
process.env.AWS_ACCESS_KEY_ID = "test-only-aws-key"
process.env.AWS_SECRET_ACCESS_KEY = "test-only-aws-secret"
process.env.AWS_EC2_METADATA_DISABLED = "true"

// Testes nunca usam o Redis local (compartilhado com o `pnpm dev`). O
// jest.config.js e o medusa-config chamam loadEnv, que sempre carrega o .env
// (com REDIS_URL). Uma string vazia não basta: o dotenv-expand trata "" como
// não definido e a sobrescreve com o valor do .env. Um espaço é preservado, e o
// validateEnv apara o valor e o trata como ausente (módulos em memória).
process.env.REDIS_URL = " "
