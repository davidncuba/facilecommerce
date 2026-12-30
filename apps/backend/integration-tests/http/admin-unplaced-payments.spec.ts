import { readFileSync } from "fs"
import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { Modules } from "@medusajs/framework/utils"
import orderPaymentFlagsLayout, {
  WIDGET_ID,
} from "../../src/migration-scripts/order-payment-flags-layout"
import { PAYMENT_INCIDENTS_MODULE } from "../../src/modules/payment-incidents"
import type PaymentIncidentsModuleService from "../../src/modules/payment-incidents/service"
import { loadStoreProfile } from "../../src/lib/store-profile"
import { setupWholesaleFixture } from "../helpers/wholesale"

jest.setTimeout(120_000)
const profile = loadStoreProfile(`${__dirname}/../../../../stores/yespack/profile.json`)

const URL = "/admin/pagamentos-sem-pedido"
const DAY = 24 * 60 * 60 * 1000

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    let fixture: Awaited<ReturnType<typeof setupWholesaleFixture>>

    beforeEach(async () => {
      fixture = await setupWholesaleFixture(getContainer(), profile)
    })

    const incidents = () =>
      getContainer().resolve<PaymentIncidentsModuleService>(PAYMENT_INCIDENTS_MODULE)

    const fail = (e: any) => e.response
    const list = () => api.get(URL, fixture.admin).catch(fail)
    const resolve = (id: string, config: unknown = fixture.admin) =>
      api.post(`${URL}/${id}/resolver`, {}, config).catch(fail)

    /** Incidente de um pagamento de R$ 123,45; `resolvedDaysAgo` já o fecha. */
    const incident = async (mpOrderId: string, resolvedDaysAgo?: number) => {
      const row = await incidents().recordUnplacedPayment({
        mp_order_id: mpOrderId,
        cart_id: `cart_${mpOrderId}`,
        amount: 123.45,
        reason: "[FICTÍCIO] sem estoque",
      })
      if (resolvedDaysAgo !== undefined) {
        await incidents().updateUnplacedPayments({
          id: row.id,
          resolved_at: new Date(Date.now() - resolvedDaysAgo * DAY),
        })
      }
      return row.id as string
    }

    describe("/admin/pagamentos-sem-pedido", () => {
      it("recusa sem login", async () => {
        const id = await incident("ORD_A")
        expect((await api.get(URL).catch(fail)).status).toBe(401)
        expect((await resolve(id, {})).status).toBe(401)
        expect(
          (await incidents().retrieveUnplacedPayment(id)).resolved_at
        ).toBeNull()
      })

      it("lista os abertos primeiro e depois os resolvidos nos últimos 30 dias", async () => {
        const recent = await incident("ORD_RESOLVIDO", 1)
        const open = await incident("ORD_ABERTO")
        await incident("ORD_ANTIGO", 31)
        const older = await incident("ORD_RESOLVIDO_ANTES", 29)

        const res = await list()

        expect(res.status).toBe(200)
        expect(res.data.unplaced_payments.map((row: any) => row.id)).toEqual([
          open,
          recent,
          older,
        ])
        expect(res.data.unplaced_payments[0]).toMatchObject({
          id: open,
          mp_order_id: "ORD_ABERTO",
          cart_id: "cart_ORD_ABERTO",
          amount: 123.45,
          reason: "[FICTÍCIO] sem estoque",
          resolved_at: null,
        })
      })

      it("não corta a lista na paginação padrão", async () => {
        for (let i = 0; i < 20; i++) {
          await incident(`ORD_${i}`)
        }
        expect((await list()).data.unplaced_payments).toHaveLength(20)
      })

      it("marca como resolvido e repetir mantém a primeira data", async () => {
        const id = await incident("ORD_A")

        const first = await resolve(id)
        expect(first.status).toBe(200)
        const resolvedAt = first.data.unplaced_payment.resolved_at
        expect(resolvedAt).toEqual(expect.any(String))

        const again = await resolve(id)
        expect(again.status).toBe(200)
        expect(again.data.unplaced_payment.resolved_at).toBe(resolvedAt)
      })

      it("responde 404 para um id que não existe", async () => {
        expect((await resolve("unpay_nao_existe")).status).toBe(404)
      })
    })

    describe("layout padrão do pedido", () => {
      const KEY = `widget:${WIDGET_ID}`
      const run = () => orderPaymentFlagsLayout({ container: getContainer() })
      const defaults = async () =>
        (await api.get("/admin/layouts/order.details/configuration", fixture.admin))
          .data.default_configuration?.configuration.widgets

      it("usa o id que o quadro declara", () => {
        const widget = readFileSync(
          `${__dirname}/../../src/admin/widgets/order-payment-flags-widget.tsx`,
          "utf8"
        )
        expect(widget).toContain(`id: "${WIDGET_ID}"`)
      })

      it("põe o quadro antes das seções do pedido", async () => {
        await run()

        expect((await defaults())[KEY]).toEqual({ order: -1 })
      })

      it("mantém o que já está no layout e a escolha do dono para o quadro", async () => {
        const settings = getContainer().resolve(Modules.SETTINGS)
        const other = { hidden: true, order: 3 }
        await settings.setSystemDefaultLayoutConfiguration("order.details", {
          widgets: { "core:other": other },
        })

        await run()
        expect(await defaults()).toEqual({
          "core:other": other,
          [KEY]: { order: -1 },
        })

        await settings.setSystemDefaultLayoutConfiguration("order.details", {
          widgets: { [KEY]: { order: 5 } },
        })
        await run()
        expect(await defaults()).toEqual({ [KEY]: { order: 5 } })
      })
    })
  },
})
