import { buildCheckoutOrder } from "../build-order"

const input = {
  cartId: "cart_01ABC",
  amount: 123.4,
  email: "a@b.com",
  storeUrl: "https://loja.test",
  brand: { itemTitle: "Pedido Loja", categoryId: "others" },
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
      items: [
        { title: "Pedido Loja", quantity: 1, unit_price: "123.40", category_id: "others" },
      ],
      config: {
        online: {
          success_url:
            "https://loja.test/checkout/retorno?resultado=aprovado",
          pending_url:
            "https://loja.test/checkout/retorno?resultado=pendente",
          failure_url: "https://loja.test/checkout/retorno?resultado=falha",
          auto_return: "all",
          transaction_security: {
            validation: "on_fraud_risk",
            liability_shift: "required",
          },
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

  it("sem marca na fatura, comprador nem cadastro, não manda esses campos", () => {
    const body = buildCheckoutOrder(input)

    expect(body.config.statement_descriptor).toBeUndefined()
    expect(body.additional_info).toBeUndefined()
    expect(body.items[0].description).toBeUndefined()
    expect(body.payer).toEqual({ email: "a@b.com" })
  })

  it("leva fatura, comprador, descrição e data de cadastro", () => {
    const body = buildCheckoutOrder({
      ...input,
      brand: { itemTitle: "Pedido Loja", categoryId: "home", statementDescriptor: "LOJA" },
      payer: {
        first_name: "Maria",
        last_name: "Souza",
        identification: { type: "CPF", number: "52998224725" },
        phone: { area_code: "14", number: "998765432" },
      },
      itemDescription: "2x Caixa",
      registrationDate: "2026-12-01T10:00:00.000Z",
    })

    expect(body.config.statement_descriptor).toBe("LOJA")
    expect(body.items).toEqual([
      {
        title: "Pedido Loja",
        quantity: 1,
        unit_price: "123.40",
        category_id: "home",
        description: "2x Caixa",
      },
    ])
    expect(body.payer).toEqual({
      email: "a@b.com",
      first_name: "Maria",
      last_name: "Souza",
      identification: { type: "CPF", number: "52998224725" },
      phone: { area_code: "14", number: "998765432" },
    })
    expect(body.additional_info).toEqual({
      "payer.registration_date": "2026-12-01T10:00:00.000Z",
    })
  })

  it("o e-mail da sessão sempre vence", () => {
    const body = buildCheckoutOrder({
      ...input,
      payer: { email: "outro@x.com" } as never,
    })
    expect(body.payer.email).toBe("a@b.com")
  })

  it("sem os dados do comprador, mantém 3DS, fatura e categoria da loja", () => {
    const body = buildCheckoutOrder({
      ...input,
      brand: { itemTitle: "Pedido Loja", categoryId: "home", statementDescriptor: "LOJA" },
      payer: { first_name: "Maria" },
      itemDescription: "2x Caixa",
      registrationDate: "2026-12-01T10:00:00.000Z",
      plain: true,
    })

    expect(body.payer).toEqual({ email: "a@b.com" })
    expect(body.items).toEqual([
      { title: "Pedido Loja", quantity: 1, unit_price: "123.40", category_id: "home" },
    ])
    expect(body.config.statement_descriptor).toBe("LOJA")
    expect(body.config.online.transaction_security).toEqual({
      validation: "on_fraud_risk",
      liability_shift: "required",
    })
    expect(body.additional_info).toBeUndefined()
  })
})
