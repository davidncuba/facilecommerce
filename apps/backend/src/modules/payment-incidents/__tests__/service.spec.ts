import { moduleIntegrationTestRunner } from "@medusajs/test-utils"
import { PAYMENT_INCIDENTS_MODULE } from ".."
import BackorderHold from "../models/backorder-hold"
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
  moduleModels: [UnplacedPayment, BackorderHold],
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
      expect(recorded.last_attempt_at).toBeTruthy()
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

    it("lists open incidents due for a slow retry", async () => {
      const MIN = 60 * 1000
      const now = new Date()
      const ago = (minutes: number) => new Date(now.getTime() - minutes * MIN)
      const due = await service.recordUnplacedPayment(input({ mp_order_id: "DUE" }))
      const recent = await service.recordUnplacedPayment(input({ mp_order_id: "RECENT" }))
      const old = await service.recordUnplacedPayment(input({ mp_order_id: "OLD" }))
      const done = await service.recordUnplacedPayment(input({ mp_order_id: "DONE" }))
      await service.updateUnplacedPayments([
        { id: due.id, last_attempt_at: ago(31) },
        { id: recent.id, last_attempt_at: ago(5) },
        { id: old.id, last_attempt_at: ago(31), created_at: ago(49 * 60) },
        { id: done.id, last_attempt_at: ago(31), resolved_at: now },
      ] as any)

      const rows = await service.listRetryableUnplacedPayments({
        intervalMs: 30 * MIN,
        windowMs: 48 * 60 * MIN,
        limit: 10,
        now,
      })

      expect(rows.map((row) => row.mp_order_id)).toEqual(["DUE"])

      await service.markUnplacedPaymentsAttempted([due.id], now)
      expect(
        await service.listRetryableUnplacedPayments({
          intervalMs: 30 * MIN,
          windowMs: 48 * 60 * MIN,
          limit: 10,
          now,
        })
      ).toEqual([])
    })
  },
})
