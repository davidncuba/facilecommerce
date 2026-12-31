import { resendBody } from "../../admin/lib/resend-body"

const line = { kind: "order_shipped", fulfillment_id: "ful_1" }

describe("resendBody", () => {
  it("campo intocado: não manda o endereço, mesmo que o pedido já tenha outro", () => {
    expect(resendBody(line, "antigo@example.com", "antigo@example.com")).toEqual({
      kind: "order_shipped",
      fulfillment_id: "ful_1",
    })
  })

  it("campo alterado: manda o endereço novo", () => {
    expect(
      resendBody(
        { kind: "order_confirmed", fulfillment_id: null },
        "antigo@example.com",
        "novo@example.com"
      )
    ).toEqual({ kind: "order_confirmed", email: "novo@example.com" })
  })
})
