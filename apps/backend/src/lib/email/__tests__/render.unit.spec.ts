import { readFileSync } from "node:fs"
import path from "node:path"
import { GET } from "../../../api/email/logo/route"
import type { OrderEmailView } from "../order-view"
import { renderEmail } from "../render"

const view: OrderEmailView = {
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

const logoUrl = "https://api.exemplo.com.br/email/logo"
const adminOrderUrl = "https://admin.exemplo.com.br/app/orders/order_1"
const shipment = {
  carrier: "Correios",
  trackingNumbers: ["AA123456789BR"],
  trackingUrls: ["https://rastreio.exemplo.com.br/AA123456789BR"],
}

/** Sem comentários do React nem negrito, e com todo espaço como espaço comum. */
const flat = (value: string) =>
  value.replace(/<!--.*?-->|<\/?strong>/gs, "").replace(/[\s\u00a0]+/g, " ")

const all = async () => ({
  order_confirmed: await renderEmail("order_confirmed", { view, logoUrl }),
  order_shipped: await renderEmail("order_shipped", {
    view,
    logoUrl,
    shipment,
  }),
  order_canceled: await renderEmail("order_canceled", { view, logoUrl }),
  owner_new_order: await renderEmail("owner_new_order", {
    view,
    logoUrl,
    adminOrderUrl,
  }),
})

describe("renderEmail", () => {
  it("cada tipo tem o assunto exato", async () => {
    const emails = await all()

    expect(emails.order_confirmed.subject).toBe(
      "Recebemos o seu pedido nº 1042"
    )
    expect(emails.order_shipped.subject).toBe(
      "O seu pedido nº 1042 foi enviado"
    )
    expect(emails.order_canceled.subject).toBe(
      "O seu pedido nº 1042 foi cancelado"
    )
    expect(flat(emails.owner_new_order.subject)).toBe(
      "Pedido novo nº 1042 — R$ 390,00"
    )
  })

  it("todos têm o estilo, o logo e o rodapé, sem SVG", async () => {
    for (const { html, text } of Object.values(await all())) {
      expect(html).not.toContain("<svg")
      expect(html).toContain("max-width:520px")
      expect(html).toContain("#0D843B")
      expect(html).toContain(`src="${logoUrl}"`)
      expect(html).toContain('alt="Yespack"')
      for (const body of [flat(html), flat(text)]) {
        expect(body).toContain("Dúvidas? É só responder este e-mail.")
        expect(body).toContain("Yespack · Botucatu/SP")
        expect(body).not.toContain("Ver o pedido")
      }
    }
  })

  it("pedido confirmado: itens, valores, prazo e pagamento", async () => {
    const { html, text } = await renderEmail("order_confirmed", {
      view,
      logoUrl,
    })

    for (const body of [flat(html), flat(text)]) {
      for (const expected of [
        "Caixa de Papelão",
        "P / Kraft",
        "100 × R$ 3,50",
        "R$ 350,00",
        "Sacola Kraft",
        "R$ 60,00",
        "BEMVINDO",
        "− R$ 20,00",
        "R$ 0,00",
        "grátis",
        "R$ 390,00",
        "até 10 dias úteis",
        "3 de produção + 7 da transportadora Correios",
        "Pago pelo Mercado Pago.",
        "Parcelamentos com juros aparecem na fatura do cartão.",
        "Rua Exemplo, 100 — Centro",
        "31/12/2026",
      ]) {
        // O texto puro pode escrever os títulos em maiúsculas.
        expect(body.toLowerCase()).toContain(expected.toLowerCase())
      }
    }
  })

  it("pedido confirmado sem prazo, sem desconto e sem endereço", async () => {
    const { html, text } = await renderEmail("order_confirmed", {
      view: {
        ...view,
        freight: null,
        address: null,
        discount: 0,
        promoCodes: [],
      },
      logoUrl,
    })

    for (const body of [flat(html), flat(text)]) {
      expect(body).not.toContain("dias úteis")
      expect(body).not.toContain("Desconto")
    }
  })

  it("pedido enviado com código e link", async () => {
    const { html, text } = await renderEmail("order_shipped", {
      view,
      logoUrl,
      shipment,
    })

    expect(html).toContain(`href="${shipment.trackingUrls[0]}"`)
    for (const body of [flat(html), flat(text)]) {
      expect(body).toContain("Correios")
      expect(body).toContain("AA123456789BR")
      expect(body).toContain(shipment.trackingUrls[0])
      expect(body).not.toContain("O código de rastreio chega em breve.")
    }
  })

  it("pedido enviado sem código", async () => {
    const { html, text } = await renderEmail("order_shipped", {
      view,
      logoUrl,
      shipment: { carrier: null, trackingNumbers: [], trackingUrls: [] },
    })

    for (const body of [flat(html), flat(text)]) {
      expect(body).toContain("O código de rastreio chega em breve.")
    }
  })

  it("pedido enviado não repete código nem link", async () => {
    const url = shipment.trackingUrls[0]
    const { html, text } = await renderEmail("order_shipped", {
      view,
      logoUrl,
      shipment: {
        carrier: "Correios",
        trackingNumbers: ["AA123456789BR", "AA123456789BR", "BB987654321BR"],
        trackingUrls: [url, url],
      },
    })

    expect(html.split(`href="${url}"`)).toHaveLength(2)
    for (const body of [flat(html), flat(text)]) {
      expect(body).toContain("Código de rastreio: AA123456789BR, BB987654321BR")
      expect(body).not.toContain("AA123456789BR, AA123456789BR")
      expect(body.match(/Acompanhe a entrega/g)).toHaveLength(1)
    }
  })

  it("pedido enviado: só http(s) vira link; outro valor é descartado", async () => {
    const { html, text } = await renderEmail("order_shipped", {
      view,
      logoUrl,
      shipment: {
        carrier: "Correios",
        trackingNumbers: ["AA123456789BR"],
        trackingUrls: ["javascript:alert(1)", "rastreio.exemplo.com.br/AA", "https://ok.exemplo.com.br/AA"],
      },
    })

    expect(html).toContain('href="https://ok.exemplo.com.br/AA"')
    expect(html).not.toContain("javascript:")
    for (const body of [flat(html), flat(text)]) {
      expect(body).not.toContain("rastreio.exemplo.com.br/AA")
    }
    expect(html.match(/Acompanhe a entrega/g)).toHaveLength(1)
  })

  it("pedido cancelado tem a frase exata", async () => {
    const { html, text } = await renderEmail("order_canceled", {
      view,
      logoUrl,
    })

    for (const body of [flat(html), flat(text)]) {
      expect(body).toContain(
        "Se houve cobrança, o valor será devolvido pelo Mercado Pago. No cartão, pode levar até duas faturas; no PIX, volta para a conta de origem."
      )
    }
  })

  it("aviso ao dono: total, cliente, link do admin e marcas", async () => {
    const { html, text } = await renderEmail("owner_new_order", {
      view,
      logoUrl,
      adminOrderUrl,
    })

    expect(html).toContain(`href="${adminOrderUrl}"`)
    for (const body of [flat(html), flat(text)]) {
      expect(body).toContain("R$ 390,00")
      expect(body).toContain("cliente@exemplo.com.br")
      expect(body).toContain(adminOrderUrl)
      for (const flag of view.flags) {
        expect(body).toContain(flag)
      }
    }
  })
})

describe("GET /email/logo", () => {
  it("devolve o PNG de src/assets com cache público", async () => {
    const headers: Record<string, string> = {}
    let sent: Buffer | undefined
    const res = {
      set: (values: Record<string, string>) => Object.assign(headers, values),
      send: (body: Buffer) => {
        sent = body
      },
    }

    await GET({} as never, res as never)

    expect(headers).toEqual({
      "Content-Type": "image/png",
      "Cache-Control": "public, max-age=86400",
    })
    const file = readFileSync(
      path.resolve(__dirname, "../../../assets/email/yespack-logo.png")
    )
    // O build só compila TypeScript: a cópia em base64 tem de ser a do arquivo.
    expect(sent?.equals(file)).toBe(true)
  })
})
