import type { FreeShippingRule } from "../../lib/shipping/free-shipping"

/** O formulário guarda a regra em estado: outra regra buscada o remonta. */
export const freeShippingFormKey = (rule: FreeShippingRule) =>
  JSON.stringify(rule)

export const specsKey = (productId: string) => ["product-specs", productId]

export const productSpecsQueryOptions = <T>(
  productId: string,
  queryFn: () => Promise<T>
) => ({
  queryKey: specsKey(productId),
  queryFn,
  // Uma edição nativa da variante não invalida a chave: busca de novo ao abrir.
  refetchOnMount: "always" as const,
})
