import { QueryClient, QueryObserver } from "@tanstack/react-query"
import {
  freeShippingFormKey,
  productSpecsQueryOptions,
} from "../../admin/lib/queries"

describe("formulário de frete grátis", () => {
  const rule = {
    enabled: false,
    min_subtotal: null,
    starts_on: null,
    ends_on: null,
    states: [],
  }

  it("a chave muda quando a regra buscada muda", () => {
    expect(freeShippingFormKey(rule)).toBe(freeShippingFormKey({ ...rule }))
    expect(freeShippingFormKey({ ...rule, enabled: true })).not.toBe(
      freeShippingFormKey(rule)
    )
  })
})

describe("dados técnicos do produto", () => {
  it("busca de novo ao abrir, mesmo com o cache do admin ainda válido", async () => {
    // O admin do Medusa considera os dados válidos por 90 s.
    const client = new QueryClient({
      defaultOptions: { queries: { staleTime: 90_000 } },
    })
    const queryFn = jest.fn().mockResolvedValue("novo")
    const options = productSpecsQueryOptions("prod_1", queryFn)
    client.setQueryData(options.queryKey, "velho")

    const unsubscribe = new QueryObserver(client, options).subscribe(() => {})

    expect(queryFn).toHaveBeenCalledTimes(1)
    unsubscribe()
    client.clear()
  })
})
