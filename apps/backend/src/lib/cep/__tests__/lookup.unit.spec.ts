import { logger } from "@medusajs/framework/logger"
import { lookupCep } from "../lookup"

const DAY = 24 * 60 * 60 * 1000

type Reply = { status?: number; body?: unknown } | Error

const viaCepBody = {
  cep: "01310-100",
  logradouro: "Avenida Paulista",
  bairro: "Bela Vista",
  localidade: "São Paulo",
  uf: "SP",
  ibge: "3550308",
}
const brasilApiBody = {
  cep: "01310100",
  state: "SP",
  city: "São Paulo",
  neighborhood: "Bela Vista",
  street: "Avenida Paulista",
  service: "open-cep",
  ibge: { city: "3550308", state: "35" },
}

const reply = async (value: Reply) => {
  if (value instanceof Error) {
    throw value
  }
  return new Response(JSON.stringify(value.body ?? {}), {
    status: value.status ?? 200,
  })
}

function fakeFetch(viaCep: Reply, brasilApi: Reply = new Error("sem rede")) {
  return jest.fn((url: any, _init?: RequestInit) =>
    reply(String(url).includes("viacep.com.br") ? viaCep : brasilApi)
  )
}

// O cache é do processo: cada teste usa um CEP diferente.
let next = 1000000
const newCep = () => String(++next).padStart(8, "0")

describe("lookupCep", () => {
  beforeAll(() => {
    jest.spyOn(logger, "warn").mockImplementation(() => logger)
  })

  it("mapeia a resposta do ViaCEP", async () => {
    const cep = newCep()
    const fetch = fakeFetch({ body: viaCepBody })

    expect(await lookupCep(cep, { fetch })).toEqual({
      postal_code: cep,
      street: "Avenida Paulista",
      neighborhood: "Bela Vista",
      city: "São Paulo",
      state: "SP",
      ibge_code: "3550308",
    })
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(fetch.mock.calls[0][0]).toBe(
      `https://viacep.com.br/ws/${cep}/json/`
    )
  })

  it("devolve rua e bairro vazios em CEP de cidade inteira", async () => {
    const fetch = fakeFetch({
      body: { ...viaCepBody, logradouro: "", bairro: "" },
    })

    expect(await lookupCep(newCep(), { fetch })).toMatchObject({
      street: "",
      neighborhood: "",
      city: "São Paulo",
    })
  })

  it.each([true, "true"])(
    "erro %p do ViaCEP é not_found, sem chamar a BrasilAPI",
    async (erro) => {
      const fetch = fakeFetch({ body: { erro } }, { body: brasilApiBody })

      expect(await lookupCep(newCep(), { fetch })).toBe("not_found")
      expect(fetch).toHaveBeenCalledTimes(1)
    }
  )

  it.each<[string, Reply]>([
    ["5xx", { status: 502 }],
    ["erro de rede", new Error("ECONNRESET")],
    ["resposta sem cidade", { body: {} }],
  ])("usa a BrasilAPI quando o ViaCEP falha com %s", async (_name, viaCep) => {
    const cep = newCep()
    const fetch = fakeFetch(viaCep, { body: brasilApiBody })

    expect(await lookupCep(cep, { fetch })).toEqual({
      postal_code: cep,
      street: "Avenida Paulista",
      neighborhood: "Bela Vista",
      city: "São Paulo",
      state: "SP",
      ibge_code: "3550308",
    })
    expect(fetch.mock.calls[1][0]).toBe(
      `https://brasilapi.com.br/api/cep/v1/${cep}`
    )
  })

  it("deixa o ibge_code vazio quando a BrasilAPI não manda o ibge", async () => {
    const { ibge: _ibge, ...semIbge } = brasilApiBody
    const fetch = fakeFetch({ status: 500 }, { body: semIbge })

    expect(await lookupCep(newCep(), { fetch })).toMatchObject({
      city: "São Paulo",
      ibge_code: "",
    })
  })

  it("desiste do ViaCEP depois de 3 s e usa a BrasilAPI", async () => {
    const fetch = jest.fn((url: any, init?: RequestInit) =>
      String(url).includes("viacep.com.br")
        ? new Promise<Response>((_resolve, reject) => {
            init!.signal!.addEventListener("abort", () =>
              reject(init!.signal!.reason)
            )
          })
        : reply({ body: brasilApiBody })
    )
    const started = Date.now()

    expect(await lookupCep(newCep(), { fetch })).toMatchObject({
      city: "São Paulo",
    })
    expect(Date.now() - started).toBeGreaterThanOrEqual(2900)
  }, 10_000)

  it("404 da BrasilAPI com o ViaCEP fora é not_found", async () => {
    const fetch = fakeFetch({ status: 503 }, { status: 404 })

    expect(await lookupCep(newCep(), { fetch })).toBe("not_found")
  })

  it("não guarda o 404 da BrasilAPI: o ViaCEP estava fora", async () => {
    const cep = newCep()

    expect(
      await lookupCep(cep, { fetch: fakeFetch({ status: 503 }, { status: 404 }) })
    ).toBe("not_found")
    expect(
      await lookupCep(cep, { fetch: fakeFetch({ body: viaCepBody }) })
    ).toMatchObject({ city: "São Paulo" })
  })

  it("devolve unavailable quando os dois falham e não guarda", async () => {
    const cep = newCep()
    const fetch = fakeFetch({ status: 500 }, { status: 500 })

    expect(await lookupCep(cep, { fetch })).toBe("unavailable")
    expect(await lookupCep(cep, { fetch })).toBe("unavailable")
    expect(fetch).toHaveBeenCalledTimes(4)
  })

  it.each<[string, Reply]>([
    ["o endereço", { body: viaCepBody }],
    ["o not_found", { body: { erro: true } }],
  ])("guarda %s por 24 h", async (_name, viaCep) => {
    const cep = newCep()
    const fetch = fakeFetch(viaCep)
    let time = 0
    const now = () => time

    const first = await lookupCep(cep, { fetch, now })
    time = DAY - 1
    expect(await lookupCep(cep, { fetch, now })).toEqual(first)
    expect(fetch).toHaveBeenCalledTimes(1)

    time = DAY
    await lookupCep(cep, { fetch, now })
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it("guarda no máximo 5 000 CEPs, saindo os mais antigos", async () => {
    const fetch = fakeFetch({ body: viaCepBody })
    const ceps = Array.from({ length: 5001 }, newCep)
    for (const cep of ceps) {
      await lookupCep(cep, { fetch })
    }
    fetch.mockClear()

    await lookupCep(ceps[1], { fetch })
    await lookupCep(ceps[5000], { fetch })
    expect(fetch).not.toHaveBeenCalled()

    await lookupCep(ceps[0], { fetch })
    expect(fetch).toHaveBeenCalledTimes(1)
  })
})
