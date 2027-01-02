import { describe, expect, it } from "vitest"
import { REMOVED, scrubBreadcrumb, scrubEvent, scrubText } from "../src"

const token = "a1B2c3D4e5F6g7H8i9J0k1L2m3N4"

const event = () => ({
  event_id: "abc123",
  level: "error",
  message: "Pedido do cliente joao@ex.com, telefone (11) 98765-4321",
  user: { id: "cus_1", email: "joao@ex.com", ip_address: "203.0.113.9" },
  request: {
    url: `https://loja.test/checkout?token=${token}&email=joao@ex.com`,
    method: "POST",
    headers: { authorization: "Bearer segredo", cookie: "sessao=xyz" },
    cookies: { sessao: "xyz" },
    data: { email: "joao@ex.com" },
    query_string: "token=abc",
  },
  exception: {
    values: [
      {
        type: "Error",
        value: "Falha para joao@ex.com CPF 123.456.789-09",
        stacktrace: {
          frames: [
            {
              filename: "app.js",
              lineno: 10,
              context_line: 'throw new Error("falha para maria@ex.com")',
              pre_context: ["const cpf = '98765432100'"],
              vars: { email: "maria@ex.com" },
            },
          ],
        },
      },
    ],
  },
  server_name: "notebook-da-maria",
  breadcrumbs: [
    {
      category: "http",
      message: "GET /store/carts",
      data: { url: `https://api.test/store/carts?token=${token}`, status_code: 500 },
    },
    { category: "navigation", message: "CNPJ 12345678000195 CEP 01310-100" },
    { category: "console", message: "Maria da Silva, Rua Augusta 10" },
  ],
  extra: {
    address: { address_1: "Rua das Flores, 123", city: "São Paulo" },
    note: "documento 12345678909",
  },
  contexts: {
    customer: { phone: "+55 11 98765-4321", name: "João" },
    runtime: { name: "node", version: "v22.23.4" },
  },
  tags: { store: "yespack" },
})

describe("scrubEvent", () => {
  it("não deixa nenhum dado pessoal no evento", () => {
    const text = JSON.stringify(scrubEvent(event()))
    for (const value of [
      "joao@ex.com",
      "123.456.789-09",
      "12345678909",
      "12345678000195",
      "01310-100",
      "98765-4321",
      token,
      "Rua das Flores",
      "Bearer segredo",
      "sessao=xyz",
      "203.0.113.9",
      "token=abc",
      "maria@ex.com",
      "98765432100",
      "notebook-da-maria",
      "Rua Augusta",
    ]) {
      expect(text).not.toContain(value)
    }
  })

  it("mantém a estrutura do evento", () => {
    const result = scrubEvent(event())
    expect(result.event_id).toBe("abc123")
    expect(result.user).toBeUndefined()
    expect(result.request).toEqual({
      url: "https://loja.test/checkout",
      method: "POST",
    })
    expect(result.exception.values[0]).toEqual({
      type: "Error",
      value: `Falha para ${REMOVED} CPF ${REMOVED}`,
      stacktrace: {
        frames: [
          {
            filename: "app.js",
            lineno: 10,
            context_line: `throw new Error("falha para ${REMOVED}")`,
            pre_context: [`const cpf = '${REMOVED}'`],
          },
        ],
      },
    })
    expect(result.breadcrumbs).toHaveLength(2)
    expect(result.breadcrumbs[0].data).toEqual({
      url: "https://api.test/store/carts",
      status_code: 500,
    })
    expect(result.extra.address).toBe(REMOVED)
    expect(result.contexts.customer).toEqual({ phone: REMOVED, name: "João" })
    expect(result.contexts.runtime).toEqual({ name: "node", version: "v22.23.4" })
    expect(result.tags).toEqual({ store: "yespack" })
  })

  it("apaga o valor das chaves sensíveis em qualquer profundidade", () => {
    const result = scrubEvent({
      extra: {
        a: { b: [{ customer_email: "x", billing_address: { x: 1 }, postal_code: "1" }] },
        Authorization: "y",
        password: "z",
        client_secret: "w",
        document_number: "1",
        cpf: "1",
      },
    })
    expect(result.extra).toEqual({
      a: { b: [{ customer_email: REMOVED, billing_address: REMOVED, postal_code: REMOVED }] },
      Authorization: REMOVED,
      password: REMOVED,
      client_secret: REMOVED,
      document_number: REMOVED,
      cpf: REMOVED,
    })
  })

  it("não quebra com referência circular", () => {
    const extra: Record<string, unknown> = { name: "x" }
    extra.self = extra
    expect(() => scrubEvent({ extra })).not.toThrow()
  })

  it("não troca números curtos nem ids do Medusa", () => {
    expect(scrubText("pedido order_01HZ status 500 em 2027-01-01")).toBe(
      "pedido order_01HZ status 500 em 2027-01-01"
    )
  })
})

describe("quadros e mecanismo da exceção", () => {
  it("tira a query do arquivo do quadro e mantém o caminho", () => {
    const result = scrubEvent({
      exception: {
        values: [
          {
            value: "x",
            stacktrace: {
              frames: [
                {
                  filename: `https://loja.test/_next/static/chunks/a1b2c3.js?token=${token}`,
                  abs_path: "https://loja.test/checkout?email=joao@ex.com#passo",
                  vars: { email: "joao@ex.com" },
                },
              ],
            },
          },
        ],
      },
    })
    const frame = result.exception.values[0].stacktrace.frames[0]
    expect(frame).toEqual({
      filename: "https://loja.test/_next/static/chunks/a1b2c3.js",
      abs_path: "https://loja.test/checkout",
    })
    expect("vars" in frame).toBe(false)
  })

  it("limpa o data do mecanismo", () => {
    const result = scrubEvent({
      exception: {
        values: [
          {
            value: "x",
            mechanism: {
              type: "onunhandledrejection",
              handled: false,
              data: { reason: "falha para joao@ex.com", email: "joao@ex.com", function: "fetch" },
            },
          },
        ],
      },
    })
    expect(result.exception.values[0].mechanism).toEqual({
      type: "onunhandledrejection",
      handled: false,
      data: { reason: `falha para ${REMOVED}`, email: REMOVED, function: "fetch" },
    })
  })
})

describe("scrubBreadcrumb", () => {
  it("descarta o do console", () => {
    expect(scrubBreadcrumb({ category: "console", message: "qualquer coisa" })).toBeNull()
  })

  it("tira a query da URL e os dados pessoais da mensagem", () => {
    expect(
      scrubBreadcrumb({
        category: "fetch",
        message: "falha para maria@ex.com",
        data: { url: `/api?token=${token}`, method: "GET" },
      })
    ).toEqual({
      category: "fetch",
      message: `falha para ${REMOVED}`,
      data: { url: "/api", method: "GET" },
    })
  })
})
