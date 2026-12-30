import { regionPaymentProviders } from "../region-payment-providers"

const MP = "pp_mercadopago_mercadopago"
const SYSTEM = "pp_system_default"

it("sem Mercado Pago, mantém o que a região tem", () =>
  expect(
    regionPaymentProviders([SYSTEM], { mercadopago: false, production: false })
  ).toEqual([SYSTEM]))

it("liga o Mercado Pago sem duplicar e mantém o de teste fora de produção", () => {
  const options = { mercadopago: true, production: false }
  expect(regionPaymentProviders([SYSTEM], options)).toEqual([SYSTEM, MP])
  expect(regionPaymentProviders([SYSTEM, MP], options)).toEqual([SYSTEM, MP])
})

it("em produção tira o pagamento de teste", () =>
  expect(
    regionPaymentProviders([SYSTEM, "pp_outro"], {
      mercadopago: true,
      production: true,
    })
  ).toEqual(["pp_outro", MP]))
