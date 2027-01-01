import { z } from "zod"
import type { MelhorEnvioService } from "../melhorenvio/types"
import { loadStoreProfile } from "../store-profile"

const FEATURES = ["payments", "shipping", "email", "files"] as const

/** As integrações que a loja usa; a produção só exige as variáveis delas. */
export type StoreFeatures = Record<(typeof FEATURES)[number], boolean>

export type AppEnv = {
  nodeEnv: "development" | "test" | "production"
  storeSlug: string
  storeProfilePath: string
  features: StoreFeatures
  databaseUrl: string
  redisUrl?: string
  jwtSecret: string
  cookieSecret: string
  storeCors: string
  adminCors: string
  authCors: string
  workerMode: "shared" | "server" | "worker"
  adminDisabled: boolean
  /** Ausente sem `S3_FILE_BUCKET`: os arquivos ficam no disco local. */
  files?: {
    bucket: string
    fileUrl: string
    region: string
  }
  /** Segredo que o servidor da loja apresenta ao backend. */
  storeServerSecret?: string
  /** Ausente sem `MERCADOPAGO_ACCESS_TOKEN`: a loja sobe sem o provider. */
  mercadopago?: {
    accessToken: string
    webhookSecret: string
    apiUrl?: string
    storeUrl: string
  }
  /** `null` sem `MELHORENVIO_TOKEN`: a loja sobe sem o frete calculado. */
  melhorenvio: {
    token: string
    environment: "sandbox" | "production"
    userAgent: string
    /** Do perfil da loja (`shipping.melhorEnvio.services`). */
    services: MelhorEnvioService[]
  } | null
  /** `null` sem `EMAIL_FROM`: os e-mails só vão para o log. */
  email: {
    from: string
    ownerTo: string
    region: string
    configurationSet: string
    /** Só em testes: um SES falso. */
    endpoint?: string
    adminUrl: string
    backendUrl: string
  } | null
  /** `null` sem `SENTRY_DSN`: nenhum erro vai ao Sentry. */
  sentry: {
    dsn: string
    environment: string
  } | null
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
    z.enum(["development", "test", "production"], {
      error: (issue) =>
        issue.input === undefined
          ? "é obrigatória"
          : "deve ser development, test ou production",
    })
  ),
  STORE_SLUG: required,
  STORE_PROFILE_PATH: required,
  // Sem o `optional`: vazia (nenhuma integração) difere de ausente (todas).
  STORE_FEATURES: z.string().optional(),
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
  MELHORENVIO_TOKEN: optional(z.string().optional()),
  MELHORENVIO_ENVIRONMENT: optional(
    z
      .enum(["sandbox", "production"], {
        error: "deve ser sandbox ou production",
      })
      .optional()
  ),
  MELHORENVIO_USER_AGENT: optional(z.string().optional()),
  EMAIL_FROM: optional(z.string().optional()),
  EMAIL_OWNER_TO: optional(z.string().optional()),
  SES_REGION: optional(z.string().optional()),
  SES_CONFIGURATION_SET: optional(z.string().optional()),
  SES_ENDPOINT: optional(z.string().optional()),
  ADMIN_PUBLIC_URL: optional(z.string().optional()),
  BACKEND_PUBLIC_URL: optional(z.string().optional()),
  S3_FILE_BUCKET: optional(z.string().optional()),
  S3_FILE_URL: optional(z.string().optional()),
  S3_REGION: optional(z.string().optional()),
  STORE_SERVER_SECRET: optional(z.string().optional()),
  SENTRY_DSN: optional(z.string().optional()),
  SENTRY_ENVIRONMENT: optional(z.string().optional()),
  /** Só no `RUN` do build da imagem, onde os segredos ainda não existem. */
  FACILE_BUILD: optional(z.string().optional()),
})

const SECRET_KEYS = [
  "JWT_SECRET",
  "COOKIE_SECRET",
  "STORE_SERVER_SECRET",
] as const
const CORS_KEYS = ["STORE_CORS", "ADMIN_CORS", "AUTH_CORS"] as const
const S3_KEYS = ["S3_FILE_BUCKET", "S3_FILE_URL", "S3_REGION"] as const
const MERCADOPAGO_API_URL = "https://api.mercadopago.com"
/** Os delimitadores que o Medusa trata como regex numa origem de CORS. */
const CORS_REGEX = /^([/~@;%#'])(.*?)\1([gimsuy]*)$/
const MIN_SECRET_LENGTH = 32
/** Com o token presente, ou em produção, as três andam juntas. */
const MERCADOPAGO_KEYS = [
  "MERCADOPAGO_ACCESS_TOKEN",
  "MERCADOPAGO_WEBHOOK_SECRET",
  "STORE_PUBLIC_URL",
] as const
/** Com o token presente, ou em produção, as três andam juntas. */
const MELHORENVIO_KEYS = [
  "MELHORENVIO_TOKEN",
  "MELHORENVIO_ENVIRONMENT",
  "MELHORENVIO_USER_AGENT",
] as const
/** Com o remetente presente, ou em produção, todas andam juntas. */
const EMAIL_KEYS = [
  "EMAIL_FROM",
  "EMAIL_OWNER_TO",
  "SES_REGION",
  "SES_CONFIGURATION_SET",
  "ADMIN_PUBLIC_URL",
  "BACKEND_PUBLIC_URL",
] as const
const EMAIL_URL_KEYS = ["ADMIN_PUBLIC_URL", "BACKEND_PUBLIC_URL"] as const
/** Marcas dos segredos versionados no Git (`.env.example` e testes). */
const PUBLIC_SECRET_MARKERS = ["change-me", "dev-only", "test-only"]

const isWeakSecret = (secret: string) =>
  secret === "supersecret" ||
  secret.length < MIN_SECRET_LENGTH ||
  PUBLIC_SECRET_MARKERS.some((m) => secret.toLowerCase().includes(m))

/** Ausente = todas, para a loja que não declara nada continuar estrita. */
function parseFeatures(value: string | undefined) {
  const names =
    value === undefined
      ? [...FEATURES]
      : value
          .split(",")
          .map((name) => name.trim())
          .filter(Boolean)
  const features = Object.fromEntries(
    FEATURES.map((feature) => [feature, names.includes(feature)])
  ) as StoreFeatures
  const issues = names
    .filter((name) => !(FEATURES as readonly string[]).includes(name))
    .map(
      (name) =>
        `STORE_FEATURES: valor desconhecido "${name}" (aceitos: ${FEATURES.join(", ")})`
    )
  return { features, issues }
}

function productionIssues(
  data: z.infer<typeof EnvSchema>,
  features: StoreFeatures
): string[] {
  const issues: string[] = []

  if (!data.REDIS_URL) {
    issues.push("REDIS_URL: é obrigatória em produção")
  }

  for (const key of SECRET_KEYS) {
    const secret = data[key]
    if (!secret) {
      issues.push(`${key}: é obrigatória em produção`)
    } else if (isWeakSecret(secret)) {
      issues.push(
        `${key}: em produção precisa de ao menos ${MIN_SECRET_LENGTH} caracteres e não pode ser "supersecret" nem um valor de exemplo (${PUBLIC_SECRET_MARKERS.join(", ")})`
      )
    }
  }

  for (const key of CORS_KEYS) {
    const origins = data[key].split(",").map((origin) => origin.trim())
    if (origins.some((origin) => CORS_REGEX.test(origin))) {
      issues.push(`${key}: origem em forma de regex não é permitida em produção`)
    } else if (origins.some((origin) => origin.includes("*"))) {
      issues.push(`${key}: curinga "*" não é permitido em produção`)
    }
  }

  const apiUrl = data.MERCADOPAGO_API_URL
  if (apiUrl && apiUrl.replace(/\/+$/, "") !== MERCADOPAGO_API_URL) {
    issues.push(
      `MERCADOPAGO_API_URL: em produção deve ficar vazia ou ser ${MERCADOPAGO_API_URL}`
    )
  }
  if (data.STORE_PUBLIC_URL && !data.STORE_PUBLIC_URL.startsWith("https://")) {
    issues.push("STORE_PUBLIC_URL: precisa ser https em produção")
  }
  for (const key of EMAIL_URL_KEYS) {
    if (data[key] && !data[key].startsWith("https://")) {
      issues.push(`${key}: precisa ser https em produção`)
    }
  }
  if (data.SES_ENDPOINT) {
    issues.push("SES_ENDPOINT: em produção deve ficar vazia")
  }
  for (const key of features.files ? S3_KEYS : []) {
    if (!data[key]) {
      issues.push(`${key}: é obrigatória em produção`)
    }
  }

  // Os retornos do pagamento e os e-mails levam o cliente de volta à loja. Com
  // `payments`, quem cobra é `mercadoPagoIssues`.
  if (features.email && !features.payments && !data.STORE_PUBLIC_URL) {
    issues.push("STORE_PUBLIC_URL: é obrigatória em produção")
  }

  return issues
}

function mercadoPagoIssues(
  data: z.infer<typeof EnvSchema>,
  features: StoreFeatures
): string[] {
  // Também no build da imagem, que não declara STORE_FEATURES.
  const production = data.NODE_ENV === "production" && features.payments
  if (!production && !data.MERCADOPAGO_ACCESS_TOKEN) {
    return []
  }
  const when = production ? "em produção" : "com MERCADOPAGO_ACCESS_TOKEN"
  return MERCADOPAGO_KEYS.filter((key) => !data[key]).map(
    (key) => `${key}: é obrigatória ${when}`
  )
}

/** No build da imagem (`FACILE_BUILD`) a produção não exige o token. */
function melhorEnvioIssues(
  data: z.infer<typeof EnvSchema>,
  production: boolean
): string[] {
  if (!production && !data.MELHORENVIO_TOKEN) {
    return []
  }
  const when = production ? "em produção" : "com MELHORENVIO_TOKEN"
  return MELHORENVIO_KEYS.filter((key) => !data[key]).map(
    (key) => `${key}: é obrigatória ${when}`
  )
}

/** No build da imagem (`FACILE_BUILD`) a produção não exige o e-mail. */
function emailIssues(
  data: z.infer<typeof EnvSchema>,
  production: boolean
): string[] {
  if (!production && !data.EMAIL_FROM) {
    return []
  }
  const when = production ? "em produção" : "com EMAIL_FROM"
  const issues = EMAIL_KEYS.filter((key) => !data[key]).map(
    (key) => `${key}: é obrigatória ${when}`
  )
  // O provider monta `<marca> <EMAIL_FROM>`: um nome aqui sairia em dobro.
  if (data.EMAIL_FROM && !/^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(data.EMAIL_FROM)) {
    issues.push("EMAIL_FROM: precisa ser só o endereço (pedidos@yespack.com.br)")
  }
  return issues
}

/** Onde o S3 é opcional, ele não pode vir pela metade. */
function s3Issues(
  data: z.infer<typeof EnvSchema>,
  features: StoreFeatures
): string[] {
  const requiredByProduction =
    data.NODE_ENV === "production" && features.files
  if (requiredByProduction || !data.S3_FILE_BUCKET) {
    return []
  }
  return S3_KEYS.filter((key) => !data[key]).map(
    (key) => `${key}: é obrigatória com S3_FILE_BUCKET`
  )
}

function filesConfig(data: z.infer<typeof EnvSchema>): AppEnv["files"] {
  const {
    S3_FILE_BUCKET: bucket,
    S3_FILE_URL: fileUrl,
    S3_REGION: region,
  } = data
  if (!bucket || !fileUrl || !region) {
    return undefined
  }
  return { bucket, fileUrl, region }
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

function melhorEnvioConfig(
  data: z.infer<typeof EnvSchema>
): AppEnv["melhorenvio"] {
  const {
    MELHORENVIO_TOKEN: token,
    MELHORENVIO_ENVIRONMENT: environment,
    MELHORENVIO_USER_AGENT: userAgent,
  } = data
  if (!token || !environment || !userAgent) {
    return null
  }
  const profile = loadStoreProfile(data.STORE_PROFILE_PATH)
  return {
    token,
    environment,
    userAgent,
    services: profile.shipping?.melhorEnvio?.services ?? [],
  }
}

function emailConfig(data: z.infer<typeof EnvSchema>): AppEnv["email"] {
  const {
    EMAIL_FROM: from,
    EMAIL_OWNER_TO: ownerTo,
    SES_REGION: region,
    SES_CONFIGURATION_SET: configurationSet,
    ADMIN_PUBLIC_URL: adminUrl,
    BACKEND_PUBLIC_URL: backendUrl,
  } = data
  if (
    !from ||
    !ownerTo ||
    !region ||
    !configurationSet ||
    !adminUrl ||
    !backendUrl
  ) {
    return null
  }
  return {
    from,
    ownerTo,
    region,
    configurationSet,
    endpoint: data.SES_ENDPOINT,
    // Os caminhos são concatenados a elas.
    adminUrl: adminUrl.replace(/\/+$/, ""),
    backendUrl: backendUrl.replace(/\/+$/, ""),
  }
}

/** Sem ambiente declarado, o evento conta como de homologação. */
const sentryConfig = (data: z.infer<typeof EnvSchema>): AppEnv["sentry"] =>
  data.SENTRY_DSN
    ? { dsn: data.SENTRY_DSN, environment: data.SENTRY_ENVIRONMENT ?? "homolog" }
    : null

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
  const { features, issues: featureIssues } = parseFeatures(data.STORE_FEATURES)
  const checkProduction =
    data.NODE_ENV === "production" && data.FACILE_BUILD !== "1"
  const issues = [
    ...featureIssues,
    ...(checkProduction ? productionIssues(data, features) : []),
    ...s3Issues(data, features),
    ...mercadoPagoIssues(data, features),
    ...melhorEnvioIssues(data, checkProduction && features.shipping),
    ...emailIssues(data, checkProduction && features.email),
  ]
  if (issues.length) {
    throw envError(issues)
  }

  return {
    nodeEnv: data.NODE_ENV,
    storeSlug: data.STORE_SLUG,
    storeProfilePath: data.STORE_PROFILE_PATH,
    features,
    databaseUrl: data.DATABASE_URL,
    redisUrl: data.REDIS_URL,
    jwtSecret: data.JWT_SECRET,
    cookieSecret: data.COOKIE_SECRET,
    storeCors: data.STORE_CORS,
    adminCors: data.ADMIN_CORS,
    authCors: data.AUTH_CORS,
    workerMode: data.MEDUSA_WORKER_MODE,
    adminDisabled: data.ADMIN_DISABLED === "true",
    files: filesConfig(data),
    storeServerSecret: data.STORE_SERVER_SECRET,
    mercadopago: mercadoPagoConfig(data),
    melhorenvio: melhorEnvioConfig(data),
    email: emailConfig(data),
    sentry: sentryConfig(data),
  }
}
