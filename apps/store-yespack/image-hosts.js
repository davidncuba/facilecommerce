/**
 * Origens das imagens para o `next/image` otimizar. O backend local de
 * desenvolvimento (localhost) entra sozinho; as outras (S3/CloudFront na
 * Fase 5) vêm de `NEXT_PUBLIC_IMAGE_HOSTS`: origens `https://host[/caminho]`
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

/** O backend roda na própria máquina (desenvolvimento ou `next start` local). */
function isLocalBackend(backendUrl) {
  try {
    return LOCAL_HOSTS.includes(new URL(backendUrl).hostname)
  } catch {
    return false
  }
}

/**
 * `images` do next.config. Com o backend local, as fotos dele
 * (`http://localhost:9000/static/...`) precisam de `dangerouslyAllowLocalIP`:
 * o Next 16 recusa otimizar endereço local. Com backend remoto, nem o
 * localhost nem IP local são aceitos.
 *
 * @param {Record<string, string | undefined>} env
 */
function imageConfig(env) {
  const local = isLocalBackend(
    env.NEXT_PUBLIC_MEDUSA_BACKEND_URL ?? "http://localhost:9000"
  )

  return {
    dangerouslyAllowLocalIP: local,
    remotePatterns: [
      ...(local ? [{ protocol: "http", hostname: "localhost" }] : []),
      ...parseImageHosts(env[VARIABLE]),
    ],
  }
}

module.exports = { imageConfig, parseImageHosts }
