const { withSentryConfig } = require("@sentry/nextjs/config")
const checkEnvVariables = require("./check-env-variables")
const { imageConfig } = require("./image-hosts")

checkEnvVariables()

/**
 * @type {import('next').NextConfig}
 */
const nextConfig = {
  reactStrictMode: true,
  // @facilecommerce/ui exporta o código-fonte (TSX), sem build próprio.
  transpilePackages: ["@facilecommerce/ui"],
  logging: {
    fetches: {
      fullUrl: true,
    },
  },
  typescript: {
    ignoreBuildErrors: true,
  },
  images: imageConfig(process.env),
  // O navegador só enxerga NEXT_PUBLIC_*: o ambiente do Sentry entra no build.
  env: {
    NEXT_PUBLIC_SENTRY_ENVIRONMENT:
      process.env.SENTRY_ENVIRONMENT?.trim() || "homolog",
  },
}

// Só a captura de erros: sem envio de source maps, sem release criada no
// Sentry, sem túnel e sem a telemetria do plugin (o build não fala com o
// sentry.io).
module.exports = withSentryConfig(nextConfig, {
  telemetry: false,
  silent: true,
  sourcemaps: { disable: true },
  release: { create: false, finalize: false },
})
