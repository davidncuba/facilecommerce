import { MercadoPagoError } from "../../mercadopago/client"
import { describeExternalError } from "../safe-error"

describe("describeExternalError", () => {
  it("fica só com nome, código e status", () => {
    const error = Object.assign(new Error("token inválido para joao@ex.com"), {
      name: "MercadoPagoError",
      code: "invalid_token",
      status: 401,
      body: { payer: { email: "joao@ex.com" } },
    })
    expect(describeExternalError(error)).toBe("MercadoPagoError code=invalid_token status=401")
  })

  it("nunca leva a mensagem nem o corpo", () => {
    const error = Object.assign(new Error("Falha para joao@ex.com CPF 123.456.789-09"), {
      response: { data: "joao@ex.com" },
    })
    const text = describeExternalError(error)
    expect(text).toBe("Error")
    expect(text).not.toContain("joao@ex.com")
  })

  it("aceita statusCode e código numérico", () => {
    expect(describeExternalError({ name: "SesSendError", code: 17, statusCode: 503 })).toBe(
      "SesSendError code=17 status=503"
    )
  })

  it("descarta nome e código que não parecem identificadores", () => {
    expect(
      describeExternalError({ name: "joao@ex.com", code: "falha para joao@ex.com", status: "401" })
    ).toBe("Error")
  })

  it("descreve o erro do cliente do Mercado Pago", () => {
    expect(
      describeExternalError(new MercadoPagoError({ status: 401, code: "invalid_token", transient: false }))
    ).toBe("MercadoPagoError code=invalid_token status=401")
  })

  it("aguenta valores que não são erro", () => {
    expect(describeExternalError("joao@ex.com")).toBe("Error")
    expect(describeExternalError(null)).toBe("Error")
    expect(describeExternalError(undefined)).toBe("Error")
  })
})
