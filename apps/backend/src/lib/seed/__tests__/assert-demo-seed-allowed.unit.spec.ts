import { assertDemoSeedAllowed } from "../assert-demo-seed-allowed"

it("desenvolvimento e teste passam", () => {
  expect(() => assertDemoSeedAllowed("development")).not.toThrow()
  expect(() => assertDemoSeedAllowed("test")).not.toThrow()
})
it("produção sem a liberação é recusada", () =>
  expect(() => assertDemoSeedAllowed("production")).toThrow(/seed:demo recusado: NODE_ENV=production/))
it("produção liberada para a homologação passa", () =>
  expect(() => assertDemoSeedAllowed("production", "homologacao")).not.toThrow())
it("qualquer outro valor de liberação é recusado", () => {
  for (const value of ["sim", "true", "1", "Homologacao", ""]) {
    expect(() => assertDemoSeedAllowed("production", value)).toThrow("seed:demo recusado")
  }
})
