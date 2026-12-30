const BASE_URL = "https://sandbox.melhorenvio.com.br"

/** Cotações fictícias dos quatro serviços do perfil, para um volume de 1 kg. */
const SERVICES = [
  { id: 1, name: "PAC", price: 25, delivery_time: 5, company: { name: "Correios" } },
  { id: 2, name: "SEDEX", price: 40, delivery_time: 2, company: { name: "Correios" } },
  { id: 3, name: ".Package", price: 30, delivery_time: 4, company: { name: "Jadlog" } },
  { id: 4, name: ".Com", price: 35, delivery_time: 3, company: { name: "Jadlog" } },
]

type Request = {
  to: { postal_code: string }
  volumes: { weight: number }[]
}

/**
 * Simula o Melhor Envio: o `fetch` para a API responde as cotações acima, mais
 * R$ 1,00 por quilo além do primeiro (o resto segue para o `fetch` de verdade).
 * `down` derruba o serviço, `increase` muda os preços, `failing` devolve erro para os ids dados e
 * `requests` guarda o que foi pedido. Desfaça com `jest.restoreAllMocks()`.
 */
export function simulateMelhorEnvio() {
  const fake = {
    down: false,
    /** Reais somados a todas as cotações. */
    increase: 0,
    failing: (_request: Request): number[] => [],
    requests: [] as Request[],
  }
  const realFetch = global.fetch
  jest.spyOn(global, "fetch").mockImplementation(async (input, init) => {
    if (!String(input).startsWith(BASE_URL)) {
      return realFetch(input, init)
    }
    const request = JSON.parse(String(init?.body)) as Request
    fake.requests.push(request)
    if (fake.down) {
      return new Response("", { status: 503 })
    }
    const extra =
      request.volumes.reduce((sum, volume) => sum + volume.weight, 0) - 1
    const failing = fake.failing(request)
    return new Response(
      JSON.stringify(
        SERVICES.map(({ price, ...service }) =>
          failing.includes(service.id)
            ? { id: service.id, error: "Serviço indisponível para o trecho." }
            : { ...service, price: (price + extra + fake.increase).toFixed(2) }
        )
      ),
      { status: 200 }
    )
  })
  return fake
}
