import { describe, expect, it } from "vitest"
import { legacyNames, type StoreDeploy } from "../src/index"

const store = (slug: string, zone: string) => ({ slug, zone }) as StoreDeploy

const legacyEdge = {
  originCertParameter: "/facilecommerce/edge/origin-cert",
  originKeyParameter: "/facilecommerce/edge/origin-key",
  originCertHostnamesParameter: "/facilecommerce/edge/origin-cert-hostnames",
  edgeDir: "",
}

describe("legacyNames", () => {
  it("mantém os nomes antigos da Yespack", () => {
    expect(legacyNames(store("yespack", "yespack.com.br"))).toEqual({
      ...legacyEdge,
      logGroup: "/facilecommerce/yespack",
      dnsParameterPrefix: "/facilecommerce/dns",
      accessAppPrefix: "facilecommerce",
      storefrontAccessApp: "facilecommerce-homolog",
    })
  })

  it("dá a uma loja nova na zona antiga os nomes dela e o certificado da zona", () => {
    expect(legacyNames(store("teste", "yespack.com.br"))).toEqual({
      ...legacyEdge,
      logGroup: "/facilecommerce/teste",
      dnsParameterPrefix: "/facilecommerce/dns/teste",
      accessAppPrefix: "facilecommerce-teste",
      storefrontAccessApp: "facilecommerce-teste-storefront",
    })
  })

  it("separa certificado e pasta da borda por zona", () => {
    expect(legacyNames(store("makecub", "makecub.co.uk"))).toEqual({
      logGroup: "/facilecommerce/makecub",
      dnsParameterPrefix: "/facilecommerce/dns/makecub",
      originCertParameter: "/facilecommerce/edge/makecub.co.uk/origin-cert",
      originKeyParameter: "/facilecommerce/edge/makecub.co.uk/origin-key",
      originCertHostnamesParameter: "/facilecommerce/edge/makecub.co.uk/origin-cert-hostnames",
      edgeDir: "makecub.co.uk",
      accessAppPrefix: "facilecommerce-makecub",
      storefrontAccessApp: "facilecommerce-makecub-storefront",
    })
  })
})
