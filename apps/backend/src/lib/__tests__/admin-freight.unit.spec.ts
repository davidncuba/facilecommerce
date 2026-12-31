import {
  HONORED_REASON_LABELS,
  readOrderFreight,
} from "../../admin/lib/freight"

const freight = {
  service_id: 1,
  name: "PAC",
  carrier: "Correios",
  real_price: 32.5,
  charged_price: 0,
  free_shipping: true,
  carrier_days: 7,
  production_days: 3,
  total_days: 10,
  volumes: [
    {
      weight_kg: 2,
      length_cm: 40,
      width_cm: 30,
      height_cm: 5,
      insurance_value: 120,
    },
  ],
  quoted_at: "2026-12-30T12:00:00.000Z",
}

const current_quote = { real_price: 41.9, carrier_days: 8, total_days: 11 }

const read = (data: unknown) => readOrderFreight([{ id: "sm_1", data }])

describe("readOrderFreight", () => {
  it("lê o registro do método de entrega", () => {
    expect(read({ freight, freight_key: "k" })).toEqual([
      { ...freight, id: "sm_1", honored: null },
    ])
  })

  it.each([
    ["sem métodos", undefined],
    ["método de outro provedor", [{ id: "sm_1", data: {} }]],
    ["data nulo", [{ id: "sm_1", data: null }]],
    ["freight nulo", [{ id: "sm_1", data: { freight: null } }]],
    ["freight sem preço", [{ id: "sm_1", data: { freight: {} } }]],
  ])("não mostra nada: %s", (_, methods) => {
    expect(readOrderFreight(methods)).toEqual([])
  })

  it("aceita volumes ausentes", () => {
    const [record] = read({ freight: { ...freight, volumes: undefined } })
    expect(record.volumes).toEqual([])
  })

  it.each(["rule_ended", "price_changed", "melhorenvio_unavailable"] as const)(
    "lê o frete honrado por %s",
    (reason) => {
      const [record] = read({
        freight: { ...freight, honored: true, honored_reason: reason },
      })
      expect(record.honored).toEqual({ reason, current_quote: null })
      expect(HONORED_REASON_LABELS[reason]).toBeTruthy()
    }
  )

  it("lê a cotação atual do frete honrado", () => {
    const [record] = read({
      freight: {
        ...freight,
        honored: true,
        honored_reason: "price_changed",
        current_quote,
      },
    })
    expect(record.honored?.current_quote).toEqual(current_quote)
  })

  it.each([
    ["honored nulo", { honored: null, honored_reason: "rule_ended" }],
    ["motivo nulo", { honored: true, honored_reason: null }],
    ["motivo desconhecido", { honored: true, honored_reason: "outro" }],
    ["motivo ausente", { honored: true }],
  ])("não é honrado: %s", (_, extra) => {
    const [record] = read({ freight: { ...freight, ...extra, current_quote } })
    expect(record.honored).toBeNull()
  })
})
