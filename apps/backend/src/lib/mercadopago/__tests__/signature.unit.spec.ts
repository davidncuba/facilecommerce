import { createHmac } from "crypto"
import { verifyWebhookSignature } from "../signature"

const secret = "segredo-de-teste"
const requestId = "req-123"
const ts = "1735500000"

const hmac = (dataId: string) =>
  createHmac("sha256", secret)
    .update(`id:${dataId};request-id:${requestId};ts:${ts};`)
    .digest("hex")

const v1 = hmac("ord01abc")
const valid = {
  secret,
  signatureHeader: `ts=${ts},v1=${v1}`,
  requestId,
  dataId: "ord01abc",
}

describe("verifyWebhookSignature", () => {
  it("aceita a assinatura válida", () => {
    expect(verifyWebhookSignature(valid)).toBe(true)
  })

  it("usa o data.id em minúsculas no manifesto", () => {
    expect(verifyWebhookSignature({ ...valid, dataId: "ORD01ABC" })).toBe(true)
  })

  it.each<[string, Partial<Parameters<typeof verifyWebhookSignature>[0]>]>([
    [
      "v1 alterado",
      {
        signatureHeader: `ts=${ts},v1=${v1.slice(0, -1)}${
          v1.endsWith("0") ? "1" : "0"
        }`,
      },
    ],
    ["v1 mais curto", { signatureHeader: `ts=${ts},v1=abc` }],
    ["v1 mais longo", { signatureHeader: `ts=${ts},v1=${v1}00` }],
    ["ts alterado", { signatureHeader: `ts=1,v1=${v1}` }],
    ["cabeçalho ausente", { signatureHeader: undefined }],
    ["sem ts", { signatureHeader: `v1=${v1}` }],
    ["sem v1", { signatureHeader: `ts=${ts}` }],
    ["requestId ausente", { requestId: undefined }],
    ["dataId ausente", { dataId: undefined }],
    ["outro segredo", { secret: "outro" }],
    ["segredo vazio", { secret: "" }],
  ])("recusa %s", (_name, patch) => {
    expect(verifyWebhookSignature({ ...valid, ...patch })).toBe(false)
  })
})
