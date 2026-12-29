import { describe, expect, it } from "vitest"

import type { RemotePattern } from "next/dist/shared/lib/image-config"
import { hasRemoteMatch } from "next/dist/shared/lib/match-remote-pattern"

// Módulo CommonJS lido pelo next.config.js.
import { imageConfig, parseImageHosts } from "../../../../../image-hosts"

describe("parseImageHosts", () => {
  it("lê origens https separadas por vírgula, com caminho opcional", () => {
    expect(
      parseImageHosts(
        "https://cdn.example.com, https://bucket.s3.sa-east-1.amazonaws.com/loja/"
      )
    ).toEqual([
      {
        protocol: "https",
        hostname: "cdn.example.com",
        port: "",
        pathname: "/**",
      },
      {
        protocol: "https",
        hostname: "bucket.s3.sa-east-1.amazonaws.com",
        port: "",
        pathname: "/loja/**",
      },
    ])
  })

  it("vazio ou ausente é lista vazia", () => {
    expect(parseImageHosts(undefined)).toEqual([])
    expect(parseImageHosts(" , ")).toEqual([])
  })

  it.each([
    "cdn.example.com",
    "http://cdn.example.com",
    "https://cdn.example.com?x=1",
  ])("recusa %s", (value) => {
    expect(() => parseImageHosts(value)).toThrow(/NEXT_PUBLIC_IMAGE_HOSTS/)
  })
})

describe("imageConfig", () => {
  /** O mesmo teste que o otimizador do Next faz com cada padrão. */
  const accepts = (config: ReturnType<typeof imageConfig>, url: string) =>
    // O módulo é JS: `protocol` sai como string, não como a união do Next.
    hasRemoteMatch([], config.remotePatterns as RemotePattern[], new URL(url))

  it.each([
    ["http://localhost:9000", "localhost"],
    ["http://127.0.0.1:9000", "127.0.0.1"],
    ["http://[::1]:9000", "[::1]"],
  ])(
    "com o backend local em %s, libera só as fotos dele",
    (backendUrl, hostname) => {
      const config = imageConfig({ NEXT_PUBLIC_MEDUSA_BACKEND_URL: backendUrl })

      expect(config).not.toHaveProperty("unoptimized")
      expect(config.dangerouslyAllowLocalIP).toBe(true)
      expect(config.remotePatterns).toEqual([
        { protocol: "http", hostname, port: "9000", pathname: "/static/**" },
      ])
      expect(accepts(config, `${backendUrl}/static/caixa.jpg`)).toBe(true)
      // Outro serviço local ou outro caminho do backend não passa.
      expect(accepts(config, `http://${hostname}:3000/static/caixa.jpg`)).toBe(
        false
      )
      expect(accepts(config, `${backendUrl}/admin/caixa.jpg`)).toBe(false)
    }
  )

  it("sem a variável, usa o backend padrão do desenvolvimento", () => {
    const config = imageConfig({})

    expect(config.dangerouslyAllowLocalIP).toBe(true)
    expect(accepts(config, "http://localhost:9000/static/caixa.jpg")).toBe(true)
  })

  it("com backend remoto, as fotos dele e as origens da variável", () => {
    const config = imageConfig({
      NEXT_PUBLIC_MEDUSA_BACKEND_URL: "https://api.example.com",
      NEXT_PUBLIC_IMAGE_HOSTS: "https://cdn.example.com",
    })

    expect(config.dangerouslyAllowLocalIP).toBe(false)
    expect(config.remotePatterns).toEqual([
      {
        protocol: "https",
        hostname: "api.example.com",
        port: "",
        pathname: "/static/**",
      },
      {
        protocol: "https",
        hostname: "cdn.example.com",
        port: "",
        pathname: "/**",
      },
    ])
    expect(accepts(config, "http://localhost:9000/static/caixa.jpg")).toBe(
      false
    )
  })

  it("com NEXT_PUBLIC_IMAGE_HOSTS vazio, as fotos do backend continuam", () => {
    const config = imageConfig({
      NEXT_PUBLIC_MEDUSA_BACKEND_URL: "https://api.example.com/",
      NEXT_PUBLIC_IMAGE_HOSTS: "",
    })

    expect(accepts(config, "https://api.example.com/static/caixa.jpg")).toBe(
      true
    )
  })

  it("recusa backend que não é URL", () => {
    expect(() =>
      imageConfig({ NEXT_PUBLIC_MEDUSA_BACKEND_URL: "api.example.com" })
    ).toThrow(/NEXT_PUBLIC_MEDUSA_BACKEND_URL/)
  })
})
