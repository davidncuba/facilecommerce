import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

const requestHeaders = vi.fn()
const fetchMock = vi.fn()

vi.mock("next/headers", () => ({
  headers: () => requestHeaders(),
}))

vi.stubEnv("NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY", "pk_teste")
vi.stubEnv("STORE_SERVER_SECRET", "segredo-da-loja")
vi.stubGlobal("fetch", fetchMock)

const { submitQuote } = await import("../quote")

const input = {
  name: "[FICTÍCIO] Maria",
  phone: "11 90000-0000",
  email: "maria@example.com",
  quantity: 100,
}

const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  })

const sent = () => {
  const [url, init] = fetchMock.mock.calls[0] as [URL, RequestInit]
  return { url: url.toString(), init, headers: new Headers(init.headers) }
}

describe("submitQuote", () => {
  beforeEach(() => {
    fetchMock.mockReset()
    requestHeaders.mockReset()
    requestHeaders.mockResolvedValue(
      new Headers({ "x-forwarded-for": "203.0.113.7, 10.0.0.1" })
    )
  })

  afterAll(() => {
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
  })

  it("201 devolve ok e manda a chave e o IP do cliente", async () => {
    fetchMock.mockResolvedValue(reply(201, { ok: true }))

    await expect(submitQuote(input)).resolves.toEqual({ ok: true })

    const { url, init, headers } = sent()
    expect(url).toMatch(/\/store\/custom-quotes$/)
    expect(init.method).toBe("POST")
    expect(headers.get("x-publishable-api-key")).toBe("pk_teste")
    expect(headers.get("x-facile-client-ip")).toBe("203.0.113.7")
    expect(headers.get("x-facile-store-secret")).toBe("segredo-da-loja")
    expect(JSON.parse(String(init.body))).toEqual(input)
  })

  it("sem x-forwarded-for, repassa o x-real-ip", async () => {
    requestHeaders.mockResolvedValue(
      new Headers({ "x-real-ip": "198.51.100.4" })
    )
    fetchMock.mockResolvedValue(reply(201, { ok: true }))

    await submitQuote(input)

    expect(sent().headers.get("x-facile-client-ip")).toBe("198.51.100.4")
  })

  it("429 devolve a mensagem do servidor", async () => {
    const message =
      "Muitos envios em pouco tempo. Tente de novo em alguns minutos."
    fetchMock.mockResolvedValue(reply(429, { message }))

    await expect(submitQuote(input)).resolves.toEqual({ ok: false, message })
  })

  it("400 vira erro no campo", async () => {
    fetchMock.mockResolvedValue(
      reply(400, {
        type: "invalid_data",
        message:
          "Invalid request: Value for field 'phone' too small, expected at least: '8'; Invalid email address",
      })
    )

    const result = await submitQuote(input)

    expect(result).toMatchObject({ ok: false })
    expect(result.ok === false && result.fieldErrors).toEqual({
      phone: expect.any(String),
      email: expect.any(String),
    })
  })

  it("400 sem campo conhecido vira mensagem do formulário", async () => {
    fetchMock.mockResolvedValue(
      reply(400, { message: "Invalid request: Unrecognized fields: 'foo'" })
    )

    const result = await submitQuote(input)

    expect(result).toMatchObject({ ok: false, message: expect.any(String) })
    expect(result.ok === false && result.fieldErrors).toBeFalsy()
  })

  it("500 devolve a mensagem genérica", async () => {
    fetchMock.mockResolvedValue(reply(500, { message: "boom" }))

    await expect(submitQuote(input)).resolves.toEqual({
      ok: false,
      message: "Não foi possível enviar agora. Tente de novo.",
    })
  })

  it("falha de rede devolve a mensagem genérica", async () => {
    fetchMock.mockRejectedValue(new TypeError("fetch failed"))

    await expect(submitQuote(input)).resolves.toEqual({
      ok: false,
      message: "Não foi possível enviar agora. Tente de novo.",
    })
  })

  it("dado inválido nem chega ao backend", async () => {
    const result = await submitQuote({ ...input, quantity: 0 })

    expect(fetchMock).not.toHaveBeenCalled()
    expect(result.ok === false && result.fieldErrors).toHaveProperty("quantity")
  })
})
