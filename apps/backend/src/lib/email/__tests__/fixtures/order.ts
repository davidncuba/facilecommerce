import type { OrderEmailView } from "../../order-view"

export const view: OrderEmailView = {
  id: "order_1",
  displayId: 1042,
  email: "cliente@exemplo.com.br",
  placedAt: "2026-12-31T12:00:00.000Z",
  items: [
    {
      title: "Caixa de Papelão",
      variant: "P / Kraft",
      quantity: 100,
      unitPrice: 3.5,
      total: 350,
    },
    {
      title: "Sacola Kraft",
      variant: null,
      quantity: 3,
      unitPrice: 20,
      total: 60,
    },
  ],
  subtotal: 410,
  discount: 20,
  promoCodes: ["BEMVINDO"],
  shipping: { name: "PAC", carrier: "Correios", amount: 0, free: true },
  total: 390,
  freight: { productionDays: 3, carrierDays: 7, totalDays: 10 },
  address: "Rua Exemplo, 100 — Centro — São Paulo/SP — 01310-100",
  flags: ["Total divergente", "Frete honrado"],
}

export const logoUrl = "https://api.exemplo.com.br/email/logo"
export const adminOrderUrl = "https://admin.exemplo.com.br/app/orders/order_1"
export const shipment = {
  carrier: "Correios",
  trackingNumbers: ["AA123456789BR"],
  trackingUrls: ["https://rastreio.exemplo.com.br/AA123456789BR"],
}
