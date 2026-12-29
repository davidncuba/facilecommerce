import { describe, expect, it } from "vitest"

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
  it("com o backend local, libera o localhost de desenvolvimento", () => {
    const config = imageConfig({
      NEXT_PUBLIC_MEDUSA_BACKEND_URL: "http://localhost:9000",
    })

    expect(config).not.toHaveProperty("unoptimized")
    expect(config.dangerouslyAllowLocalIP).toBe(true)
    expect(config.remotePatterns).toContainEqual({
      protocol: "http",
      hostname: "localhost",
    })
  })

  it("com backend remoto, só as origens da variável", () => {
    const config = imageConfig({
      NEXT_PUBLIC_MEDUSA_BACKEND_URL: "https://api.example.com",
      NEXT_PUBLIC_IMAGE_HOSTS: "https://cdn.example.com",
    })

    expect(config.dangerouslyAllowLocalIP).toBe(false)
    expect(config.remotePatterns).toEqual([
      {
        protocol: "https",
        hostname: "cdn.example.com",
        port: "",
        pathname: "/**",
      },
    ])
  })
})
