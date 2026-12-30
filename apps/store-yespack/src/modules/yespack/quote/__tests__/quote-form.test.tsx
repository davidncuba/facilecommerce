import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"

const submitQuote = vi.fn()

vi.mock("@lib/yespack/quote", () => ({
  submitQuote: (...args: unknown[]) => submitQuote(...args),
}))

const { default: QuoteForm } = await import("../quote-form")

const SUCCESS = "Recebemos seu pedido. Entraremos em contato em breve."

const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } })

const fillRequired = () => {
  type("Nome*", "[FICTÍCIO] Maria")
  type("Telefone / WhatsApp*", "11 90000-0000")
  type("E-mail*", "maria@example.com")
  type("Quantidade*", "100")
}

const send = () =>
  fireEvent.click(screen.getByRole("button", { name: "Enviar pedido" }))

describe("QuoteForm", () => {
  beforeEach(() => {
    submitQuote.mockReset()
  })

  it("tem os campos da spec", () => {
    render(<QuoteForm />)

    for (const label of [
      "Nome*",
      "Telefone / WhatsApp*",
      "E-mail*",
      "Empresa / confeitaria",
      "Para que é a caixa?",
      "Medida aproximada",
      "Quantidade*",
      "Prazo desejado",
      "Mensagem",
    ]) {
      expect(screen.getByLabelText(label)).toBeInTheDocument()
    }
    expect(screen.getByLabelText("Medida aproximada")).toHaveAttribute(
      "placeholder",
      "ex.: 15×12×4 cm"
    )
    expect(
      screen.getByRole("group", { name: "Com sua marca?" })
    ).toBeInTheDocument()
    expect(screen.getByRole("radio", { name: "Sim" })).toBeInTheDocument()
    expect(screen.getByRole("radio", { name: "Não" })).toBeInTheDocument()
    expect(
      screen
        .getAllByRole("option")
        .map((option) => option.textContent)
        .filter(Boolean)
    ).toEqual(
      expect.arrayContaining(["Docinhos", "Ovo de colher", "Presente", "Outro"])
    )
  })

  it("sem nome, não envia e mostra o erro no campo", async () => {
    render(<QuoteForm />)
    fillRequired()
    type("Nome*", "   ")

    send()

    const name = screen.getByLabelText("Nome*")
    await waitFor(() => expect(name).toHaveAttribute("aria-invalid", "true"))
    expect(name).toHaveAccessibleDescription("Informe seu nome.")
    expect(submitQuote).not.toHaveBeenCalled()
  })

  it("quantidade 0 mostra erro", async () => {
    render(<QuoteForm />)
    fillRequired()
    type("Quantidade*", "0")

    send()

    const quantity = screen.getByLabelText("Quantidade*")
    await waitFor(() =>
      expect(quantity).toHaveAttribute("aria-invalid", "true")
    )
    expect(quantity).toHaveAccessibleDescription(/pelo menos 1/)
    expect(submitQuote).not.toHaveBeenCalled()
  })

  it("envia os dados e, no sucesso, troca o formulário pela mensagem", async () => {
    submitQuote.mockResolvedValue({ ok: true })
    render(<QuoteForm />)
    fillRequired()
    fireEvent.change(screen.getByLabelText("Para que é a caixa?"), {
      target: { value: "docinhos" },
    })
    fireEvent.click(screen.getByRole("radio", { name: "Sim" }))

    send()

    expect(await screen.findByText(SUCCESS)).toBeInTheDocument()
    // A mensagem recebe o foco: quem rolou até o botão não a perde de vista.
    await waitFor(() => expect(screen.getByRole("status")).toHaveFocus())
    expect(
      screen.queryByRole("button", { name: "Enviar pedido" })
    ).not.toBeInTheDocument()
    expect(submitQuote).toHaveBeenCalledWith({
      name: "[FICTÍCIO] Maria",
      phone: "11 90000-0000",
      email: "maria@example.com",
      company: "",
      purpose: "docinhos",
      approx_measure: "",
      quantity: 100,
      with_brand: true,
      desired_date: "",
      message: "",
      website: "",
    })
  })

  it('"1.000" na quantidade é mil caixas', async () => {
    submitQuote.mockResolvedValue({ ok: true })
    render(<QuoteForm />)
    fillRequired()
    type("Quantidade*", "1.000")

    send()

    await waitFor(() => expect(submitQuote).toHaveBeenCalled())
    expect(submitQuote.mock.calls[0][0]).toMatchObject({ quantity: 1000 })
  })

  it("mostra a mensagem de recusa do servidor", async () => {
    const message =
      "Muitos envios em pouco tempo. Tente de novo em alguns minutos."
    submitQuote.mockResolvedValue({ ok: false, message })
    render(<QuoteForm />)
    fillRequired()

    send()

    expect(await screen.findByText(message)).toBeInTheDocument()
    // O fim da transição (botão volta de "Enviando…") pode vir num render
    // depois da mensagem: espera em vez de exigir na hora.
    expect(
      await screen.findByRole("button", { name: "Enviar pedido" })
    ).toBeInTheDocument()
  })

  it("mostra no campo o erro que o servidor devolveu", async () => {
    submitQuote.mockResolvedValue({
      ok: false,
      message: "Confira os campos destacados.",
      fieldErrors: { email: "Informe um e-mail válido." },
    })
    render(<QuoteForm />)
    fillRequired()

    send()

    const email = screen.getByLabelText("E-mail*")
    await waitFor(() => expect(email).toHaveAttribute("aria-invalid", "true"))
    expect(email).toHaveAccessibleDescription("Informe um e-mail válido.")
  })

  it("o honeypot não é focável nem visível para leitores de tela", () => {
    const { container } = render(<QuoteForm />)

    const honeypot = container.querySelector<HTMLInputElement>(
      'input[name="website"]'
    )
    expect(honeypot).not.toBeNull()
    expect(honeypot).toHaveAttribute("tabindex", "-1")
    expect(honeypot).toHaveAttribute("autocomplete", "off")
    expect(honeypot?.closest('[aria-hidden="true"]')).not.toBeNull()
  })
})
