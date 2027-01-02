import { z } from "zod"

const HOSTNAME = /^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/

const hostname = z.string().regex(HOSTNAME, "não é um nome de domínio válido")

const origin = z
  .string()
  .refine(
    (value) => URL.canParse(value) && /^https?:/.test(value) && new URL(value).origin === value,
    "não é uma origem (esquema e domínio, sem caminho nem barra no fim)"
  )

// Já são pastas do SSM ou dos segredos em /facilecommerce/: uma loja com um
// destes nomes misturaria a configuração dela com a da plataforma.
const RESERVED_SLUGS = ["cloudflare", "edge", "dns", "config", "db", "host"]

/** Verdadeiro para <rótulo>.<zona>, sem mais níveis e sem ser a própria zona. */
export function isDirectSubdomain(host: string, zone: string): boolean {
  const suffix = `.${zone}`
  return host.endsWith(suffix) && !host.slice(0, -suffix.length).includes(".") && host.length > suffix.length
}

// Objetos estritos: um campo com nome errado não pode passar calado.
export const StoreDeploySchema = z
  .strictObject({
    slug: z
      .string()
      .regex(/^[a-z][a-z0-9]{1,19}$/, "use de 2 a 20 letras minúsculas ou números, começando por letra")
      .refine((slug) => !RESERVED_SLUGS.includes(slug), `nome reservado da plataforma (${RESERVED_SLUGS.join(", ")})`),
    zone: hostname,
    domains: z.strictObject({ api: hostname, admin: hostname }),
    storefront: z.strictObject({ host: hostname.nullable(), origins: z.array(origin) }),
    port: z.int().min(1024).max(65535),
    database: z.string(),
    memLimit: z.string().regex(/^\d+m$/, 'use megabytes, como "1400m"'),
    nodeHeapMb: z.int().positive(),
    features: z.strictObject({
      payments: z.literal("mercadopago").nullable(),
      shipping: z.literal("melhorenvio").nullable(),
      email: z.boolean(),
      files: z.enum(["s3", "local"]),
    }),
    email: z
      .strictObject({ domain: hostname, from: z.email(), ownerTo: z.email() })
      .nullable(),
  })
  .superRefine((store, ctx) => {
    // O SSL universal da Cloudflare cobre um nível só abaixo da zona
    // (*.zona): api.teste.zona ficaria sem certificado na borda.
    const hosts: [string[], string | null][] = [
      [["domains", "api"], store.domains.api],
      [["domains", "admin"], store.domains.admin],
      [["storefront", "host"], store.storefront.host],
    ]
    for (const [path, host] of hosts) {
      if (host !== null && !isDirectSubdomain(host, store.zone)) {
        ctx.addIssue({
          code: "custom",
          path,
          message: `precisa ser <nome>.${store.zone}, um nível só abaixo da zona (o certificado da Cloudflare não cobre mais que isso)`,
        })
      }
    }
    if (store.database !== `fc_${store.slug}`) {
      ctx.addIssue({ code: "custom", path: ["database"], message: `precisa ser "fc_${store.slug}"` })
    }
    if (store.features.email && !store.email) {
      ctx.addIssue({ code: "custom", path: ["email"], message: "obrigatório com features.email ligado" })
    }
    if (!store.features.email && store.email) {
      ctx.addIssue({ code: "custom", path: ["email"], message: "precisa ser null com features.email desligado" })
    }
  })

export type StoreDeploy = z.infer<typeof StoreDeploySchema>
