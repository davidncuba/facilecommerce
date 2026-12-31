import {
  buildFreightContext,
  MAX_FREIGHT_KG,
  MAX_FREIGHT_UNITS,
} from "../freight-context"
import type { FreeShippingRule } from "../free-shipping"
import { buildVolumes, type ShippingUnit } from "../volumes"

const unit = (extra: Partial<ShippingUnit> = {}): ShippingUnit => ({
  variant_id: "variant_a",
  quantity: 100,
  length_cm: 20,
  width_cm: 20,
  thickness_cm: 0.04,
  weight_g: 12,
  grammage_gsm: null,
  unit_price: 2.5,
  production_days: 3,
  ...extra,
})

const RULE: FreeShippingRule = {
  enabled: true,
  min_subtotal: 100,
  starts_on: null,
  ends_on: null,
  states: ["SP"],
}

const input = (extra: Partial<Parameters<typeof buildFreightContext>[0]> = {}) => ({
  cart_id: "cart_1",
  to_postal_code: "01001-000",
  state: "SP",
  units: [unit()],
  item_total: 250,
  rule: null,
  from_postal_code: "03001000",
  services: [1, 2],
  now: new Date("2026-12-30T12:00:00Z"),
  ...extra,
})

const build = (extra?: Parameters<typeof input>[0]) =>
  buildFreightContext(input(extra))

it("monta a requisição com os volumes das unidades", () => {
  const volumes = buildVolumes([unit()])
  expect(build()).toEqual({
    request: {
      from_postal_code: "03001000",
      to_postal_code: "01001000",
      volumes: volumes.ok && volumes.volumes,
      services: [1, 2],
    },
    missing_variant_ids: [],
    production_days: 3,
    free_shipping: false,
    cache_key: expect.stringMatching(/^[0-9a-f]{64}$/),
  })
})

it.each([
  ["CEP nulo", { to_postal_code: null }],
  ["CEP incompleto", { to_postal_code: "0100100" }],
  ["sem UF", { state: null }],
  ["UF que não existe", { state: "XX" }],
  ["sem unidades (nunca lista vazia de volumes)", { units: [] }],
  ["sem CEP de origem", { from_postal_code: "" }],
  ["sem serviços", { services: [] }],
])("%s: sem requisição e sem frete grátis", (_case, extra) => {
  const context = build({ ...extra, rule: { ...RULE, states: [] } })
  expect(context.request).toBeNull()
  expect(context.free_shipping).toBe(false)
})

it("item sem dados de envio vai para missing_variant_ids", () => {
  const context = build({
    units: [unit(), unit({ variant_id: "variant_b", length_cm: null })],
  })
  expect(context.request).toBeNull()
  expect(context.missing_variant_ids).toEqual(["variant_b"])
})

it.each([
  ["unidades", { quantity: MAX_FREIGHT_UNITS + 1, weight_g: 1 }],
  ["peso", { quantity: MAX_FREIGHT_KG + 1, weight_g: 1000 }],
])("acima do teto de %s nada é calculado", (_case, extra) => {
  const context = build({ units: [unit(extra)] })
  expect(context.request).toBeNull()
  expect(context.missing_variant_ids).toEqual(["variant_a"])
})

it("no teto de unidades ainda cota", () => {
  expect(
    build({ units: [unit({ quantity: MAX_FREIGHT_UNITS })] }).request
  ).not.toBeNull()
})

it.each([
  ["regra vale", {}, true],
  ["UF minúscula", { state: "sp" }, true],
  ["UF no formato br-sp", { state: "br-sp" }, true],
  ["outra UF", { state: "PE" }, false],
  ["abaixo do mínimo", { item_total: 99.99 }, false],
  ["regra desligada", { rule: { ...RULE, enabled: false } }, false],
])("frete grátis: %s", (_case, extra, expected) => {
  expect(build({ rule: RULE, ...extra }).free_shipping).toBe(expected)
})

it("a chave muda com quantidade, CEP e regra, e não com a ordem dos itens", () => {
  const two = [unit(), unit({ variant_id: "variant_b", length_cm: 30 })]
  const key = build({ units: two }).cache_key
  expect(build({ units: [...two].reverse() }).cache_key).toBe(key)
  for (const extra of [
    { units: [unit({ quantity: 101 }), two[1]] },
    { units: two, to_postal_code: "50010000", state: "PE" },
    { units: two, rule: RULE },
    { units: two, from_postal_code: "03002000" },
    { units: two, services: [1] },
  ]) {
    expect(build(extra).cache_key).not.toBe(key)
  }
})
