/**
 * Origens das imagens para o `next/image` otimizar. As fotos do backend
 * (`NEXT_PUBLIC_MEDUSA_BACKEND_URL`) entram sozinhas; as outras (S3/CloudFront
 * na Fase 5) vêm de `NEXT_PUBLIC_IMAGE_HOSTS`: origens `https://host[/caminho]`
 * separadas por vírgula.
 */

const VARIABLE = "NEXT_PUBLIC_IMAGE_HOSTS"
const LOCAL_HOSTS = ["localhost", "127.0.0.1", "[::1]"]

/** @param {string | undefined} value */
function parseImageHosts(value) {
  return (value ?? "")
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => {
      let url

      try {
        url = new URL(entry)
      } catch {
        url = null
      }

      if (!url || url.protocol !== "https:" || url.search || url.hash) {
        throw new Error(
          `${VARIABLE}: "${entry}" não é uma origem https://host[/caminho].`
        )
      }

      return {
        protocol: "https",
        hostname: url.hostname,
        port: url.port,
        pathname: `${url.pathname.replace(/\/+$/, "")}/**`,
      }
    })
}

/** @param {string} backendUrl */
function parseBackendUrl(backendUrl) {
  try {
    return new URL(backendUrl)
  } catch {
    throw new Error(
      `NEXT_PUBLIC_MEDUSA_BACKEND_URL: "${backendUrl}" não é uma URL.`
    )
  }
}

/**
 * `images` do next.config. As fotos do próprio backend (`/static/...`) entram
 * sempre, pela origem exata dele: protocolo, host, porta e caminho. Com o
 * backend local, `dangerouslyAllowLocalIP` também: o Next 16 recusa otimizar
 * endereço local. Com backend remoto, nem o localhost nem IP local são
 * aceitos.
 *
 * @param {Record<string, string | undefined>} env
 */
function imageConfig(env) {
  const backend = parseBackendUrl(
    env.NEXT_PUBLIC_MEDUSA_BACKEND_URL ?? "http://localhost:9000"
  )

  return {
    dangerouslyAllowLocalIP: LOCAL_HOSTS.includes(backend.hostname),
    remotePatterns: [
      {
        protocol: backend.protocol.replace(/:$/, ""),
        hostname: backend.hostname,
        port: backend.port,
        pathname: `${backend.pathname.replace(/\/+$/, "")}/static/**`,
      },
      ...parseImageHosts(env[VARIABLE]),
    ],
  }
}

module.exports = { imageConfig, parseImageHosts }
