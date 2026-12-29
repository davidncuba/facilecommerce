import { getProductSpecs, type VariantSpecView } from "@lib/yespack/specs"
import { getVariantStock } from "@lib/yespack/variant-stock"

const merge = <V,>(maps: Map<string, V>[]) =>
  new Map(maps.flatMap((map) => [...map]))

/**
 * O que as linhas do carrinho precisam ler fresco, por variante: a ficha
 * técnica (mínimo, passo, prazo de produção) e o disponível. Usado pelo
 * `/carrinho` e pelo `/checkout`, para a mesma regra valer nos dois.
 *
 * Cada leitura que falha deixa a página de pé: sem a ficha vale mínimo e
 * passo 1, e sem o estoque fresco vale o que veio no carrinho (o servidor
 * recusa o que passar do estoque de qualquer jeito). `scope` só marca o log.
 */
export async function loadLineRules(
  productIds: string[],
  scope: string
): Promise<{
  specs: Map<string, VariantSpecView>
  stock: Map<string, number | null>
}> {
  const [specs, stock] = await Promise.all([
    Promise.all(
      productIds.map((id) =>
        getProductSpecs(id).catch((error: unknown) => {
          console.error(`[${scope}] especificações do produto ${id}:`, error)
          return new Map<string, VariantSpecView>()
        })
      )
    ).then(merge),
    Promise.all(
      productIds.map((id) =>
        getVariantStock(id).catch((error: unknown) => {
          console.error(`[${scope}] estoque do produto ${id}:`, error)
          return new Map<string, number | null>()
        })
      )
    ).then(merge),
  ])

  return { specs, stock }
}
