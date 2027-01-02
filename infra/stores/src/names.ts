import type { StoreDeploy } from "./schema"

// A Yespack foi criada antes de haver várias lojas e os recursos dela não mudam
// de nome. Este é o único lugar que conhece o caso especial.
const LEGACY_ZONE = "yespack.com.br"
const LEGACY_SLUG = "yespack"

export function legacyNames(store: StoreDeploy) {
  const { slug, zone } = store
  const legacyZone = zone === LEGACY_ZONE
  const legacyStore = legacyZone && slug === LEGACY_SLUG

  // Certificado e pasta da borda são da zona; o resto é da loja.
  const edgePrefix = legacyZone ? "/facilecommerce/edge" : `/facilecommerce/edge/${zone}`

  const accessAppPrefix = legacyStore ? "facilecommerce" : `facilecommerce-${slug}`

  return {
    logGroup: `/facilecommerce/${slug}`,
    dnsParameterPrefix: legacyStore ? "/facilecommerce/dns" : `/facilecommerce/dns/${slug}`,
    originCertParameter: `${edgePrefix}/origin-cert`,
    originKeyParameter: `${edgePrefix}/origin-key`,
    originCertHostnamesParameter: `${edgePrefix}/origin-cert-hostnames`,
    edgeDir: legacyZone ? "" : zone,
    accessAppPrefix,
    // Aplicativo do Access da vitrine; o do desafio ACME ganha "-acme".
    storefrontAccessApp: legacyStore ? "facilecommerce-homolog" : `${accessAppPrefix}-storefront`,
  }
}
