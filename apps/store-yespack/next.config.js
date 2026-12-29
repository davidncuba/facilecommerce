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
}

module.exports = nextConfig
