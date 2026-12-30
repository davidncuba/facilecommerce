import { z } from "zod"

export type AppEnv = {
  nodeEnv: "development" | "test" | "production"
  storeSlug: string
  storeProfilePath: string
  databaseUrl: string
  redisUrl?: string
  jwtSecret: string
  cookieSecret: string
  storeCors: string
  adminCors: string
  authCors: string
  workerMode: "shared" | "server" | "worker"
  adminDisabled: boolean
  /** Ausente sem `MERCADOPAGO_ACCESS_TOKEN`: a loja sobe sem o provider. */
  mercadopago?: {
    accessToken: string
    webhookSecret: string
    apiUrl?: string
    storeUrl: string
  }
}

export class EnvError extends Error {
  name = "EnvError"
}

const required = z
  .string({ error: "é obrigatória" })
  .trim()
  .min(1, "é obrigatória")

/** Variável vazia (`CHAVE=`) conta como não informada. */
const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess(
    (value) =>
      typeof value === "string" ? value.trim() || undefined : value,
    schema
  )

const EnvSchema = z.object({
  NODE_ENV: optional(
    z
      .enum(["development", "test", "production"], {
        error: "deve ser development, test ou production",
      })
      .default("development")
  ),
  STORE_SLUG: required,
  STORE_PROFILE_PATH: required,
  DATABASE_URL: required,
  REDIS_URL: optional(z.string().optional()),
  JWT_SECRET: required,
  COOKIE_SECRET: required,
  STORE_CORS: required,
  ADMIN_CORS: required,
  AUTH_CORS: required,
  MEDUSA_WORKER_MODE: optional(
    z
      .enum(["shared", "server", "worker"], {
        error: "deve ser shared, server ou worker",
      })
      .default("shared")
  ),
  ADMIN_DISABLED: optional(
    z
      .enum(["true", "false"], { error: "deve ser true ou false" })
      .default("false")
  ),
  MERCADOPAGO_ACCESS_TOKEN: optional(z.string().optional()),
  MERCADOPAGO_WEBHOOK_SECRET: optional(z.string().optional()),
  MERCADOPAGO_API_URL: optional(z.string().optional()),
  STORE_PUBLIC_URL: optional(z.string().optional()),
})

const SECRET_KEYS = ["JWT_SECRET", "COOKIE_SECRET"] as const
const CORS_KEYS = ["STORE_CORS", "ADMIN_CORS", "AUTH_CORS"] as const
const MIN_SECRET_LENGTH = 32
/** Com o token presente, ou em produção, as três andam juntas. */
const MERCADOPAGO_KEYS = [
  "MERCADOPAGO_ACCESS_TOKEN",
  "MERCADOPAGO_WEBHOOK_SECRET",
  "STORE_PUBLIC_URL",
] as const
/** Marcas dos segredos versionados no Git (`.env.example` e testes). */
const PUBLIC_SECRET_MARKERS = ["change-me", "dev-only", "test-only"]

const isWeakSecret = (secret: string) =>
  secret === "supersecret" ||
  secret.length < MIN_SECRET_LENGTH ||
  PUBLIC_SECRET_MARKERS.some((m) => secret.toLowerCase().includes(m))

function productionIssues(data: z.infer<typeof EnvSchema>): string[] {
  const issues: string[] = []

  if (!data.REDIS_URL) {
    issues.push("REDIS_URL: é obrigatória em produção")
  }

  for (const key of SECRET_KEYS) {
    if (isWeakSecret(data[key])) {
      issues.push(
        `${key}: em produção precisa de ao menos ${MIN_SECRET_LENGTH} caracteres e não pode ser "supersecret" nem um valor de exemplo (${PUBLIC_SECRET_MARKERS.join(", ")})`
      )
    }
  }

  for (const key of CORS_KEYS) {
    if (data[key].split(",").some((origin) => origin.includes("*"))) {
      issues.push(`${key}: curinga "*" não é permitido em produção`)
    }
  }

  return issues
}

function mercadoPagoIssues(data: z.infer<typeof EnvSchema>): string[] {
  const production = data.NODE_ENV === "production"
  if (!production && !data.MERCADOPAGO_ACCESS_TOKEN) {
    return []
  }
  const when = production ? "em produção" : "com MERCADOPAGO_ACCESS_TOKEN"
  return MERCADOPAGO_KEYS.filter((key) => !data[key]).map(
    (key) => `${key}: é obrigatória ${when}`
  )
}

function mercadoPagoConfig(
  data: z.infer<typeof EnvSchema>
): AppEnv["mercadopago"] {
  const {
    MERCADOPAGO_ACCESS_TOKEN: accessToken,
    MERCADOPAGO_WEBHOOK_SECRET: webhookSecret,
    STORE_PUBLIC_URL: storeUrl,
  } = data
  if (!accessToken || !webhookSecret || !storeUrl) {
    return undefined
  }
  return {
    accessToken,
    webhookSecret,
    apiUrl: data.MERCADOPAGO_API_URL,
    // Os caminhos de retorno são concatenados a ela.
    storeUrl: storeUrl.replace(/\/+$/, ""),
  }
}

const envError = (issues: string[]) =>
  new EnvError(
    `Variáveis de ambiente inválidas:\n${issues.map((i) => `- ${i}`).join("\n")}`
  )

export function validateEnv(env: Record<string, string | undefined>): AppEnv {
  const result = EnvSchema.safeParse(env)
  if (!result.success) {
    throw envError(
      result.error.issues.map(
        (issue) => `${issue.path.join(".")}: ${issue.message}`
      )
    )
  }

  const data = result.data
  const issues = [
    ...(data.NODE_ENV === "production" ? productionIssues(data) : []),
    ...mercadoPagoIssues(data),
  ]
  if (issues.length) {
    throw envError(issues)
  }

  return {
    nodeEnv: data.NODE_ENV,
    storeSlug: data.STORE_SLUG,
    storeProfilePath: data.STORE_PROFILE_PATH,
    databaseUrl: data.DATABASE_URL,
    redisUrl: data.REDIS_URL,
    jwtSecret: data.JWT_SECRET,
    cookieSecret: data.COOKIE_SECRET,
    storeCors: data.STORE_CORS,
    adminCors: data.ADMIN_CORS,
    authCors: data.AUTH_CORS,
    workerMode: data.MEDUSA_WORKER_MODE,
    adminDisabled: data.ADMIN_DISABLED === "true",
    mercadopago: mercadoPagoConfig(data),
  }
}
