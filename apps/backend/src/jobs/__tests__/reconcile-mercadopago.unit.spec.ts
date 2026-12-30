import type { MedusaContainer } from "@medusajs/framework/types"
import reconcileMercadoPago, { config } from "../reconcile-mercadopago"

describe("job de reconciliação do Mercado Pago", () => {
  const original = process.env.MERCADOPAGO_RECONCILE_JOB

  afterEach(() => {
    if (original === undefined) {
      delete process.env.MERCADOPAGO_RECONCILE_JOB
    } else {
      process.env.MERCADOPAGO_RECONCILE_JOB = original
    }
  })

  it("não roda com MERCADOPAGO_RECONCILE_JOB=off", async () => {
    process.env.MERCADOPAGO_RECONCILE_JOB = "off"
    const resolve = jest.fn()

    await reconcileMercadoPago({ resolve } as unknown as MedusaContainer)

    expect(resolve).not.toHaveBeenCalled()
  })

  it("roda a cada 2 minutos", () => {
    expect(config).toEqual({ name: "reconcile-mercadopago", schedule: "*/2 * * * *" })
  })
})
