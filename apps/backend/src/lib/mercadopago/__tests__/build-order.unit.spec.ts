import { buildCheckoutOrder } from "../build-order"

const input = {
  cartId: "cart_01ABC",
  amount: 123.4,
  email: "a@b.com",
  storeUrl: "https://loja.test",
}

describe("buildCheckoutOrder", () => {
  it("formats amount with two decimals", () => {
    const body = buildCheckoutOrder(input)

    expect(body).toMatchObject({
      type: "online",
      processing_mode: "manual",
      capture_mode: "automatic_async",
      external_reference: "cart_01ABC",
      total_amount: "123.40",
      expiration_time: "P1D",
      payer: { email: "a@b.com" },
      items: [{ title: "Pedido Yespack", quantity: 1, unit_price: "123.40" }],
      config: {
        online: {
          success_url:
            "https://loja.test/checkout/retorno?resultado=aprovado",
          pending_url:
            "https://loja.test/checkout/retorno?resultado=pendente",
          failure_url: "https://loja.test/checkout/retorno?resultado=falha",
          auto_return: "all",
        },
        payment_method: {
          max_installments: 12,
          not_allowed_types: ["ticket"],
        },
      },
    })
    expect(JSON.stringify(body)).not.toContain("interest_free")
  })

  it("arredonda resto de ponto flutuante para os centavos", () => {
    const body = buildCheckoutOrder({ ...input, amount: 0.1 + 0.2 })

    expect(body.total_amount).toBe("0.30")
    expect(body.items[0].unit_price).toBe("0.30")
  })
})
