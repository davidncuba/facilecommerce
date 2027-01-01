import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { GET } from "../../../api/email/logo/route"
import { loadCurrentStoreProfile } from "../../store-profile"
import { renderEmail } from "../render"
import { adminOrderUrl, logoUrl, shipment, view } from "./fixtures/order"

const yespackDir = path.resolve(__dirname, "../../../../../../stores/yespack")
const brand = loadCurrentStoreProfile().email!

/** Sem comentários do React nem negrito, e com todo espaço como espaço comum. */
const flat = (value: string) =>
  value.replace(/<!--.*?-->|<\/?strong>/gs, "").replace(/[\s\u00a0]+/g, " ")

const all = async () => ({
  order_confirmed: await renderEmail("order_confirmed", { view, logoUrl, brand }),
  order_shipped: await renderEmail("order_shipped", {
    view,
    logoUrl,
    brand,
    shipment,
  }),
  order_canceled: await renderEmail("order_canceled", { view, logoUrl, brand }),
  owner_new_order: await renderEmail("owner_new_order", {
    view,
    logoUrl,
    brand,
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
      brand,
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
      brand,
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
      brand,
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
      brand,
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
      brand,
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
      brand,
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
      brand,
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
      brand,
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

describe("marca do perfil", () => {
  const fixture = (name: string) =>
    readFileSync(path.join(__dirname, "fixtures", name), "utf-8")

  it("os e-mails da Yespack saem iguais, byte a byte, aos de antes do perfil", async () => {
    for (const [kind, { html, text }] of Object.entries(await all())) {
      expect(html).toBe(fixture(`yespack-${kind}.html`))
      expect(text).toBe(fixture(`yespack-${kind}.txt`))
    }
  })

  it("outra loja leva o nome, o rodapé e o tamanho do logo dela", async () => {
    const { html, text } = await renderEmail("order_confirmed", {
      view,
      logoUrl,
      brand: {
        brandName: "Loja Teste",
        footer: "Loja Teste · Lisboa",
        logoFile: "logo.png",
        logoWidth: 120,
        logoHeight: 40,
      },
    })

    expect(html).toContain('alt="Loja Teste"')
    expect(html).toContain('width="120"')
    expect(html).toContain('height="40"')
    for (const body of [flat(html), flat(text)]) {
      expect(body).toContain("Loja Teste · Lisboa")
      expect(body).not.toContain("Yespack")
    }
  })
})

describe("GET /email/logo", () => {
  const original = process.env.STORE_PROFILE_PATH
  let dir: string

  beforeAll(() => {
    dir = mkdtempSync(path.join(tmpdir(), "logo-"))
  })
  afterEach(() => {
    process.env.STORE_PROFILE_PATH = original
  })
  afterAll(() => rmSync(dir, { recursive: true, force: true }))

  const call = async () => {
    const headers: Record<string, string> = {}
    let sent: Buffer | undefined
    const res = {
      set: (values: Record<string, string>) => Object.assign(headers, values),
      send: (body: Buffer) => {
        sent = body
      },
    }
    await GET({} as never, res as never)
    return { headers, sent }
  }

  const useProfile = (name: string, email: object | undefined) => {
    const profile = JSON.parse(
      readFileSync(path.join(yespackDir, "profile.json"), "utf-8")
    )
    const file = path.join(dir, name)
    writeFileSync(file, JSON.stringify({ ...profile, email }))
    process.env.STORE_PROFILE_PATH = file
  }

  it("devolve o PNG ao lado do perfil, com cache público", async () => {
    const { headers, sent } = await call()

    expect(headers).toEqual({
      "Content-Type": "image/png",
      "Cache-Control": "public, max-age=86400",
    })
    const file = readFileSync(path.join(yespackDir, "email-logo.png"))
    expect(sent?.equals(file)).toBe(true)
  })

  it("lê o arquivo uma vez só", async () => {
    useProfile("cache.json", { ...brand, logoFile: "cache.png" })
    writeFileSync(path.join(dir, "cache.png"), "primeiro")
    await call()
    writeFileSync(path.join(dir, "cache.png"), "segundo")

    expect((await call()).sent?.toString()).toBe("primeiro")
  })

  it("perfil sem email responde 404", async () => {
    useProfile("sem-email.json", undefined)

    await expect(call()).rejects.toMatchObject({ type: "not_found" })
  })
})
