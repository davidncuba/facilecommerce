import { buildOrderEmailView, ORDER_EMAIL_FIELDS } from "../order-view"

const freight = {
  service_id: 1,
  name: "PAC",
  carrier: "Correios",
  real_price: 32.5,
  charged_price: 32.5,
  free_shipping: false,
  carrier_days: 7,
  production_days: 3,
  total_days: 10,
  volumes: [],
  quoted_at: "2026-12-31T12:00:00.000Z",
}

const order = (over: Record<string, unknown> = {}) => ({
  id: "order_1",
  display_id: 1042,
  email: "cliente@exemplo.com.br",
  created_at: new Date("2026-12-31T12:00:00.000Z"),
  metadata: null,
  total: 442.5,
  discount_total: 0,
  items: [
    {
      title: "P / Kraft",
      product_title: "Caixa de Papelão",
      variant_title: "P / Kraft",
      quantity: 100,
      unit_price: 3.5,
      adjustments: [],
    },
    {
      title: "Sacola",
      variant_title: null,
      quantity: 3,
      unit_price: 20,
      adjustments: [],
    },
  ],
  shipping_methods: [
    { name: "PAC", amount: 32.5, data: { freight }, adjustments: [] },
  ],
  shipping_address: {
    address_1: "Rua Exemplo",
    address_2: "",
    city: "São Paulo",
    province: "sp",
    postal_code: "01310100",
    metadata: { number: "100", neighborhood: "Centro" },
  },
  ...over,
})

describe("buildOrderEmailView", () => {
  it("itens com quantidade, preço unitário e total da linha", () => {
    const view = buildOrderEmailView(order())

    expect(view.items).toEqual([
      {
        title: "Caixa de Papelão",
        variant: "P / Kraft",
        quantity: 100,
        unitPrice: 3.5,
        total: 350,
      },
      { title: "Sacola", variant: null, quantity: 3, unitPrice: 20, total: 60 },
    ])
    expect(view).toMatchObject({
      id: "order_1",
      displayId: 1042,
      email: "cliente@exemplo.com.br",
      placedAt: "2026-12-31T12:00:00.000Z",
      subtotal: 410,
      discount: 0,
      promoCodes: [],
      total: 442.5,
      shipping: {
        name: "PAC",
        carrier: "Correios",
        amount: 32.5,
        free: false,
      },
      freight: { productionDays: 3, carrierDays: 7, totalDays: 10 },
      flags: [],
    })
  })

  it("aceita os valores como BigNumber do Medusa", () => {
    const big = (n: number) => ({ valueOf: () => n })
    const view = buildOrderEmailView(
      order({
        total: big(72),
        discount_total: { value: "8", precision: 20 },
        items: [{ title: "X", quantity: big(4), unit_price: big(20) }],
      })
    )

    expect(view.total).toBe(72)
    expect(view.discount).toBe(8)
    expect(view.items[0]).toMatchObject({ quantity: 4, total: 80 })
  })

  it("pedido cancelado mostra o total original, não o total corrente zerado", () => {
    const view = buildOrderEmailView(
      order({
        total: 0,
        summary: { original_order_total: { value: "442.5", precision: 20 } },
      })
    )

    expect(view.total).toBe(442.5)
  })

  it("sem summary, usa o total do pedido", () => {
    expect(buildOrderEmailView(order({ total: 72, summary: null })).total).toBe(72)
  })

  it("cupom e frete grátis juntos", () => {
    const view = buildOrderEmailView(
      order({
        total: 390,
        discount_total: 20,
        items: [
          {
            title: "Caixa",
            quantity: 100,
            unit_price: 4.1,
            adjustments: [{ code: "BEMVINDO" }],
          },
        ],
        shipping_methods: [
          {
            name: "PAC",
            amount: 0,
            data: {
              freight: { ...freight, charged_price: 0, free_shipping: true },
            },
          },
        ],
      })
    )

    expect(view.discount).toBe(20)
    expect(view.promoCodes).toEqual(["BEMVINDO"])
    expect(view.shipping).toMatchObject({ amount: 0, free: true })
    expect(view.total).toBe(390)
    expect(view.subtotal).toBe(410)
  })

  it("cupom só no frete: o código vem de shipping_methods[].adjustments", () => {
    const view = buildOrderEmailView(
      order({
        discount_total: 32.5,
        total: 410,
        shipping_methods: [
          {
            name: "PAC",
            amount: 32.5,
            data: { freight },
            adjustments: [{ code: "FRETEOFF" }, { code: "FRETEOFF" }],
          },
        ],
      })
    )

    expect(view.promoCodes).toEqual(["FRETEOFF"])
    expect(view.discount).toBe(32.5)
  })

  it("sem FreightRecord, freight e shipping.carrier ficam null sem lançar", () => {
    const view = buildOrderEmailView(
      order({
        shipping_methods: [{ name: "Entrega combinada", amount: 15, data: {} }],
      })
    )

    expect(view.freight).toBeNull()
    expect(view.shipping).toEqual({
      name: "Entrega combinada",
      carrier: null,
      amount: 15,
      free: false,
    })
  })

  it("sem método de entrega e sem endereço", () => {
    const view = buildOrderEmailView(
      order({ shipping_methods: [], shipping_address: null })
    )

    expect(view).toMatchObject({
      shipping: null,
      freight: null,
      address: null,
    })
  })

  it('frete honrado entra em flags como "Frete honrado" e usa charged_price', () => {
    const view = buildOrderEmailView(
      order({
        shipping_methods: [
          {
            name: "PAC",
            amount: 99,
            data: {
              freight: { ...freight, charged_price: 28, honored: true },
            },
          },
        ],
      })
    )

    expect(view.flags).toEqual(["Frete honrado"])
    expect(view.shipping?.amount).toBe(28)
  })

  it("marcas da 3b viram rótulos", () => {
    const view = buildOrderEmailView(
      order({
        metadata: {
          payment_flags: [
            { type: "total_divergente" },
            { type: "total_divergente" },
            { type: "acima_do_estoque" },
          ],
        },
      })
    )

    expect(view.flags).toEqual([
      "Total divergente",
      "Acima do estoque — produzir",
    ])
  })

  it("endereço em uma linha", () => {
    expect(buildOrderEmailView(order()).address).toBe(
      "Rua Exemplo, 100 — Centro — São Paulo/SP — 01310-100"
    )
  })

  it("endereço com complemento", () => {
    const address = { ...order().shipping_address, address_2: "Sala 2" }

    expect(
      buildOrderEmailView(order({ shipping_address: address })).address
    ).toBe("Rua Exemplo, 100, Sala 2 — Centro — São Paulo/SP — 01310-100")
  })

  it("pede ao query.graph os campos que a visão lê", () => {
    expect(ORDER_EMAIL_FIELDS).toEqual(
      expect.arrayContaining([
        "display_id",
        "email",
        "total",
        "summary",
        "discount_total",
        "metadata",
        "items.*",
        "items.adjustments.*",
        "shipping_methods.*",
        "shipping_methods.adjustments.*",
        "shipping_address.*",
      ])
    )
  })
})
