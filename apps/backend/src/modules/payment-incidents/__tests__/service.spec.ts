import { moduleIntegrationTestRunner } from "@medusajs/test-utils"
import { PAYMENT_INCIDENTS_MODULE } from ".."
import UnplacedPayment from "../models/unplaced-payment"
import PaymentIncidentsModuleService from "../service"

jest.setTimeout(60_000)

const input = (extra = {}) => ({
  mp_order_id: "ORD1",
  cart_id: "cart_1",
  amount: 123.4,
  reason: "comprador inválido",
  ...extra,
})

moduleIntegrationTestRunner<PaymentIncidentsModuleService>({
  moduleName: PAYMENT_INCIDENTS_MODULE,
  moduleModels: [UnplacedPayment],
  resolve: "./src/modules/payment-incidents",
  testSuite: ({ service }) => {
    it("records an unplaced payment", async () => {
      const recorded = await service.recordUnplacedPayment(input())

      expect(recorded).toMatchObject({
        mp_order_id: "ORD1",
        cart_id: "cart_1",
        reason: "comprador inválido",
        resolved_at: null,
      })
      expect(Number(recorded.amount)).toBe(123.4)
    })

    it("records each MP Order once", async () => {
      const first = await service.recordUnplacedPayment(input())
      const again = await service.recordUnplacedPayment(input({ reason: "outro erro" }))

      expect(again.id).toBe(first.id)
      const rows = await service.listUnplacedPayments({ mp_order_id: "ORD1" })
      expect(rows).toHaveLength(1)
      expect(rows[0].reason).toBe("comprador inválido")
    })

    it("resolves only the open incidents of the cart", async () => {
      await service.recordUnplacedPayment(input())
      await service.recordUnplacedPayment(input({ mp_order_id: "ORD2" }))
      await service.recordUnplacedPayment(input({ mp_order_id: "ORD3", cart_id: "cart_2" }))

      const resolved = await service.resolveUnplacedPaymentsOfCart("cart_1")

      expect(resolved.map((row) => row.mp_order_id).sort()).toEqual(["ORD1", "ORD2"])
      const rows = await service.listUnplacedPayments({})
      const byOrder = Object.fromEntries(rows.map((row) => [row.mp_order_id, row]))
      expect(byOrder.ORD1.resolved_at).toBeTruthy()
      expect(byOrder.ORD2.resolved_at).toBeTruthy()
      expect(byOrder.ORD3.resolved_at).toBeNull()
    })

    it("keeps the first resolution date", async () => {
      await service.recordUnplacedPayment(input())
      const [first] = await service.resolveUnplacedPaymentsOfCart("cart_1")

      const again = await service.resolveUnplacedPaymentsOfCart("cart_1")

      expect(again).toEqual([])
      const [row] = await service.listUnplacedPayments({ mp_order_id: "ORD1" })
      expect(new Date(row.resolved_at!).getTime()).toBe(
        new Date(first.resolved_at!).getTime()
      )
    })
  },
})
