import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react"
import { redirect } from "next/navigation"
import { beforeEach, describe, expect, it, vi } from "vitest"

import type { FreightView } from "@lib/data/freight"
import type { CheckoutInitial } from "../checkout-state"

const saveContactAction = vi.fn()
const saveBuyerAction = vi.fn()
const saveAddressAction = vi.fn()
const lookupCepAction = vi.fn()
const saveShippingAction = vi.fn()
const payWithMercadoPagoAction = vi.fn()
const refresh = vi.fn()

vi.mock("../actions", () => ({
  saveContactAction: (...args: unknown[]) => saveContactAction(...args),
  saveBuyerAction: (...args: unknown[]) => saveBuyerAction(...args),
  saveAddressAction: (...args: unknown[]) => saveAddressAction(...args),
  lookupCepAction: (...args: unknown[]) => lookupCepAction(...args),
  saveShippingAction: (...args: unknown[]) => saveShippingAction(...args),
  payWithMercadoPagoAction: (...args: unknown[]) => payWithMercadoPagoAction(...args),
}))
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  useRouter: () => ({ refresh }),
}))

const { default: CheckoutForm } = await import("../checkout-form")

const CEP_NOT_FOUND =
  "CEP não encontrado. Confira o número ou preencha o endereço."

const emptyAddress = {
  postal_code: "",
  street: "",
  number: "",
  complement: "",
  neighborhood: "",
  city: "",
  province: "",
  ibge_code: "",
}

const filledAddress = {
  postal_code: "01310100",
  street: "Avenida Paulista",
  number: "1000",
  complement: "",
  neighborhood: "Bela Vista",
  city: "São Paulo",
  province: "SP",
  ibge_code: "3550308",
}

const pfBuyer = {
  type: "pf" as const,
  name: "[FICTÍCIO] Maria Souza",
  document: "52998224725",
  company_name: "",
  icms: "" as const,
  state_registration: "",
}

const fresh: CheckoutInitial = {
  email: "",
  phone: "",
  buyer: { ...pfBuyer, name: "", document: "" },
  shipping: emptyAddress,
  billing: emptyAddress,
  sameForBilling: true,
  shippingOptionId: null,
  saved: { contact: false, buyer: false, address: false, shipping: false },
}

const complete: CheckoutInitial = {
  email: "maria@example.com",
  phone: "11987654321",
  buyer: pfBuyer,
  shipping: filledAddress,
  billing: emptyAddress,
  sameForBilling: true,
  shippingOptionId: "so_test",
  saved: { contact: true, buyer: true, address: true, shipping: true },
}

const OPTION = {
  shippingOptionId: "so_test",
  name: "Correios PAC",
  carrier: "Correios",
  amount: 25,
  realAmount: 25,
  free: false,
  totalDays: 12,
}

const OTHER = {
  ...OPTION,
  shippingOptionId: "so_sedex",
  name: "Correios SEDEX",
  amount: 40,
  totalDays: 1,
}

const FREIGHT: FreightView = { status: "ok", options: [OPTION] }

const renderForm = (
  initial: CheckoutInitial,
  freight: FreightView = FREIGHT
) =>
  render(
    <CheckoutForm
      initial={initial}
      freight={freight}
      summary={<p>resumo</p>}
    />
  )

const section = (name: string) => screen.getByRole("region", { name })

const type = (label: string, value: string, within_?: HTMLElement) =>
  fireEvent.change(
    (within_ ? within(within_) : screen).getByLabelText(label),
    { target: { value } }
  )

const text = (element: Element | null) =>
  element?.textContent?.replace(/\s/g, " ") ?? ""

const finalize = () => screen.getByRole("button", { name: "Pagar com Mercado Pago" })

describe("CheckoutForm", () => {
  beforeEach(() => {
    for (const mock of [
      saveContactAction,
      saveBuyerAction,
      saveAddressAction,
      lookupCepAction,
      saveShippingAction,
      payWithMercadoPagoAction,
      refresh,
    ]) {
      mock.mockReset()
    }
  })

  describe("ordem das seções", () => {
    it("Contato, Comprador, Entrega, Frete, Pagamento", () => {
      renderForm(fresh)

      expect(
        screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)
      ).toEqual([
        "1Contato",
        "2Comprador",
        "3Entrega",
        "4Frete",
        "5Pagamento",
      ])
    })

    it("a próxima abre só quando a anterior salvou", async () => {
      saveContactAction.mockResolvedValue({ ok: true })
      renderForm(fresh)

      expect(within(section("Comprador")).queryByLabelText("CPF")).toBeNull()

      type("E-mail", "maria@example.com")
      type("Telefone com DDD", "(11) 98765-4321")
      fireEvent.click(
        within(section("Contato")).getByRole("button", { name: "Continuar" })
      )

      await waitFor(() =>
        expect(within(section("Comprador")).getByLabelText("CPF")).toBeVisible()
      )
      expect(saveContactAction).toHaveBeenCalledWith({
        email: "maria@example.com",
        phone: "(11) 98765-4321",
      })
      expect(text(section("Contato"))).toContain("maria@example.com")
      expect(within(section("Entrega")).queryByLabelText("CEP")).toBeNull()
      expect(refresh).toHaveBeenCalled()
    })

    it("recusa do servidor deixa a seção aberta, com a mensagem e o campo", async () => {
      saveContactAction.mockResolvedValue({
        ok: false,
        message: "Confira os campos destacados.",
        fields: { phone: "Informe um telefone com DDD." },
      })
      renderForm(fresh)

      type("E-mail", "maria@example.com")
      type("Telefone com DDD", "1198")
      fireEvent.click(screen.getByRole("button", { name: "Continuar" }))

      expect(
        await screen.findByText("Informe um telefone com DDD.")
      ).toBeInTheDocument()
      expect(screen.getByText("Confira os campos destacados.")).toBeVisible()
      expect(screen.getByLabelText("Telefone com DDD")).toHaveAttribute(
        "aria-invalid",
        "true"
      )
      expect(within(section("Comprador")).queryByLabelText("CPF")).toBeNull()
    })

    it("Editar reabre uma seção salva e trava o Finalizar até salvar", async () => {
      saveContactAction.mockResolvedValue({ ok: true })
      renderForm(complete)

      expect(finalize()).toBeEnabled()
      fireEvent.click(screen.getByRole("button", { name: "Editar contato" }))

      expect(screen.getByLabelText("E-mail")).toHaveValue("maria@example.com")
      expect(finalize()).toBeDisabled()

      fireEvent.click(screen.getByRole("button", { name: "Continuar" }))
      await waitFor(() => expect(finalize()).toBeEnabled())
      expect(screen.queryByLabelText("E-mail")).toBeNull()
    })

    it("frete que saiu do carrinho (endereço novo) volta a ser pedido", () => {
      const { rerender } = renderForm(complete)
      expect(finalize()).toBeEnabled()

      rerender(
        <CheckoutForm
          initial={{
            ...complete,
            shippingOptionId: null,
            saved: { ...complete.saved, shipping: false },
          }}
          freight={FREIGHT}
          summary={<p>resumo</p>}
        />
      )

      expect(finalize()).toBeDisabled()
      expect(
        within(section("Frete")).getByRole("button", { name: "Continuar" })
      ).toBeInTheDocument()
    })

    it("sem as seções salvas, o botão de pagar fica desligado", () => {
      renderForm(fresh)

      expect(finalize()).toBeDisabled()
    })
  })

  describe("CEP", () => {
    const atAddress: CheckoutInitial = {
      ...fresh,
      email: "maria@example.com",
      phone: "11987654321",
      buyer: pfBuyer,
      saved: { contact: true, buyer: true, address: false, shipping: false },
    }

    const found = (cep: Partial<Record<string, string>> = {}) => ({
      status: "found",
      cep: {
        postal_code: "01310100",
        street: "Avenida Paulista",
        neighborhood: "Bela Vista",
        city: "São Paulo",
        state: "SP",
        ibge_code: "3550308",
        ...cep,
      },
    })

    /** O endereço que o CEP digitado no carrinho deixa: só CEP e UF. */
    const fromCart = { ...emptyAddress, postal_code: "01310100", province: "SP" }

    it("CEP que veio do carrinho, sem rua, é consultado ao abrir", async () => {
      lookupCepAction.mockResolvedValue(found())
      renderForm({ ...atAddress, shipping: fromCart })

      await waitFor(() =>
        expect(screen.getByLabelText("Rua")).toHaveValue("Avenida Paulista")
      )
      expect(screen.getByLabelText("Bairro")).toHaveValue("Bela Vista")
      expect(screen.getByLabelText("Cidade")).toHaveValue("São Paulo")
      expect(lookupCepAction).toHaveBeenCalledWith("01310100")
      expect(lookupCepAction).toHaveBeenCalledTimes(1)
    })

    it("consulta ao abrir não sobrescreve o que o cliente já preencheu", async () => {
      lookupCepAction.mockResolvedValue(found())
      renderForm({
        ...atAddress,
        shipping: { ...fromCart, neighborhood: "Meu bairro", city: "Outra" },
      })

      await waitFor(() =>
        expect(screen.getByLabelText("Rua")).toHaveValue("Avenida Paulista")
      )
      expect(screen.getByLabelText("Bairro")).toHaveValue("Meu bairro")
      expect(screen.getByLabelText("Cidade")).toHaveValue("Outra")
    })

    it("com a rua já preenchida, abrir não consulta", () => {
      renderForm({ ...atAddress, shipping: filledAddress })

      expect(lookupCepAction).not.toHaveBeenCalled()
    })

    it("com 8 dígitos consulta e preenche rua, bairro, cidade e UF", async () => {
      lookupCepAction.mockResolvedValue(found())
      renderForm(atAddress)

      type("CEP", "01310")
      expect(lookupCepAction).not.toHaveBeenCalled()

      type("CEP", "01310-100")

      await waitFor(() =>
        expect(screen.getByLabelText("Rua")).toHaveValue("Avenida Paulista")
      )
      expect(lookupCepAction).toHaveBeenCalledWith("01310100")
      expect(lookupCepAction).toHaveBeenCalledTimes(1)
      expect(screen.getByLabelText("Bairro")).toHaveValue("Bela Vista")
      expect(screen.getByLabelText("Cidade")).toHaveValue("São Paulo")
      expect(screen.getByLabelText("UF")).toHaveValue("SP")
    })

    it("nova consulta não sobrescreve o campo que o cliente editou", async () => {
      lookupCepAction.mockResolvedValueOnce(found())
      renderForm(atAddress)

      type("CEP", "01310100")
      await waitFor(() =>
        expect(screen.getByLabelText("Rua")).toHaveValue("Avenida Paulista")
      )

      type("Rua", "Rua que eu digitei")
      lookupCepAction.mockResolvedValueOnce(
        found({
          postal_code: "20040002",
          street: "Avenida Rio Branco",
          neighborhood: "Centro",
          city: "Rio de Janeiro",
          state: "RJ",
          ibge_code: "3304557",
        })
      )
      type("CEP", "20040002")

      await waitFor(() =>
        expect(screen.getByLabelText("Bairro")).toHaveValue("Centro")
      )
      expect(screen.getByLabelText("Rua")).toHaveValue("Rua que eu digitei")
      expect(screen.getByLabelText("Cidade")).toHaveValue("Rio de Janeiro")
      expect(screen.getByLabelText("UF")).toHaveValue("RJ")
    })

    it("CEP inexistente mostra a mensagem fixa", async () => {
      lookupCepAction.mockResolvedValue({ status: "not_found" })
      renderForm(atAddress)

      type("CEP", "99999999")

      expect(await screen.findByText(CEP_NOT_FOUND)).toBeInTheDocument()
    })

    it("consulta fora do ar: sem erro, o cliente digita", async () => {
      lookupCepAction.mockResolvedValue({ status: "unavailable" })
      renderForm(atAddress)

      type("CEP", "01310100")
      await waitFor(() => expect(lookupCepAction).toHaveBeenCalled())
      await waitFor(() =>
        expect(screen.queryByText("Buscando o endereço…")).toBeNull()
      )

      expect(screen.queryByText(CEP_NOT_FOUND)).toBeNull()
      expect(screen.queryByRole("alert")).toBeEmptyDOMElement()
      type("Rua", "Rua digitada")
      expect(screen.getByLabelText("Rua")).toHaveValue("Rua digitada")
    })

    it("salva com a nota igual à entrega por padrão", async () => {
      saveAddressAction.mockResolvedValue({ ok: true })
      renderForm({ ...atAddress, shipping: filledAddress })

      expect(
        screen.getByLabelText("Endereço da nota é o mesmo da entrega")
      ).toBeChecked()
      fireEvent.click(
        within(section("Entrega")).getByRole("button", { name: "Continuar" })
      )

      await waitFor(() =>
        expect(saveAddressAction).toHaveBeenCalledWith({
          shipping: filledAddress,
          sameForBilling: true,
        })
      )
    })
  })

  describe("Comprador", () => {
    const atBuyer: CheckoutInitial = {
      ...fresh,
      email: "maria@example.com",
      phone: "11987654321",
      saved: { contact: true, buyer: false, address: false, shipping: false },
    }

    it("PJ mostra as três situações do ICMS; IE só com Contribuinte", () => {
      renderForm(atBuyer)

      expect(screen.queryByText("Situação no ICMS")).toBeNull()
      fireEvent.click(screen.getByRole("radio", { name: "Empresa" }))

      const icms = screen.getByRole("group", { name: "Situação no ICMS" })
      expect(
        within(icms)
          .getAllByRole("radio")
          .map((radio) => radio.closest("label")?.textContent)
      ).toEqual(["Contribuinte", "Contribuinte isento", "Não contribuinte"])
      expect(screen.getByLabelText("CNPJ")).toBeInTheDocument()
      expect(screen.getByLabelText("Razão social")).toBeInTheDocument()
      expect(screen.getByLabelText("Nome de quem recebe")).toBeInTheDocument()
      expect(screen.queryByLabelText("Inscrição estadual")).toBeNull()

      fireEvent.click(within(icms).getByRole("radio", { name: "Contribuinte" }))
      expect(screen.getByLabelText("Inscrição estadual")).toBeInTheDocument()

      fireEvent.click(
        within(icms).getByRole("radio", { name: "Contribuinte isento" })
      )
      expect(screen.queryByLabelText("Inscrição estadual")).toBeNull()
    })

    it("envia o formulário do tipo escolhido", async () => {
      saveBuyerAction.mockResolvedValue({ ok: true })
      renderForm(atBuyer)

      type("Nome completo", "[FICTÍCIO] Maria Souza")
      type("CPF", "529.982.247-25")
      fireEvent.click(
        within(section("Comprador")).getByRole("button", { name: "Continuar" })
      )

      await waitFor(() =>
        expect(saveBuyerAction).toHaveBeenCalledWith(
          expect.objectContaining({
            type: "pf",
            name: "[FICTÍCIO] Maria Souza",
            document: "529.982.247-25",
          })
        )
      )
    })
  })

  describe("Frete", () => {
    const atShipping: CheckoutInitial = {
      ...complete,
      shippingOptionId: null,
      saved: { contact: true, buyer: true, address: true, shipping: false },
    }

    const frete = () => within(section("Frete"))
    const next = () => frete().getByRole("button", { name: "Continuar" })

    it("mostra preço e prazo de cada opção, sem escolher entre várias", () => {
      renderForm(atShipping, { status: "ok", options: [OPTION, OTHER] })

      const shipping = text(section("Frete"))
      expect(shipping).toContain("Correios PAC — R$ 25,00")
      expect(shipping).toContain("Chega em até 12 dias úteis")
      expect(shipping).toContain("Correios SEDEX — R$ 40,00")
      expect(shipping).toContain("Chega em até 1 dia útil")
      for (const radio of frete().getAllByRole("radio")) {
        expect(radio).not.toBeChecked()
      }
    })

    it("uma única opção vem pré-selecionada, também quando chega depois", () => {
      const { rerender } = renderForm(atShipping, {
        status: "no_address",
        options: [],
      })

      rerender(
        <CheckoutForm
          initial={atShipping}
          freight={FREIGHT}
          summary={<p>resumo</p>}
        />
      )

      expect(frete().getByRole("radio")).toBeChecked()
    })

    it("opção grátis mostra Frete grátis e R$ 0,00", () => {
      renderForm(atShipping, {
        status: "ok",
        options: [{ ...OPTION, amount: 0, free: true }],
      })

      expect(text(section("Frete"))).toContain("Frete grátis")
      expect(text(section("Frete"))).toContain("R$ 0,00")
    })

    it("fora do ar: texto, Tentar de novo recarrega e não dá para continuar", () => {
      renderForm(atShipping, { status: "unavailable", options: [] })

      expect(text(section("Frete"))).toContain(
        "Não conseguimos calcular o frete agora. Tente de novo em alguns minutos."
      )
      expect(next()).toBeDisabled()
      fireEvent.click(frete().getByRole("button", { name: "Tentar de novo" }))
      expect(refresh).toHaveBeenCalled()
    })

    it("limite de consultas: mensagem própria e Tentar de novo", () => {
      renderForm(atShipping, { status: "rate_limited", options: [] })

      expect(text(section("Frete"))).toContain("Muitas consultas de frete. Aguarde alguns minutos e tente de novo.")
      expect(text(section("Frete"))).not.toContain("Não conseguimos calcular")
      expect(next()).toBeDisabled()
      fireEvent.click(frete().getByRole("button", { name: "Tentar de novo" }))
      expect(refresh).toHaveBeenCalled()
    })

    it.each([
      [
        "no_service",
        "Não encontramos opção de entrega para este pedido. Fale conosco para combinar o frete.",
      ],
      [
        "missing_data",
        "Não conseguimos calcular o frete de um dos produtos. Fale conosco para combinar o frete.",
      ],
    ] as const)("%s: texto exato, sem Tentar de novo", (status, message) => {
      renderForm(atShipping, { status, options: [] })

      expect(text(section("Frete"))).toContain(message)
      expect(next()).toBeDisabled()
      expect(
        frete().queryByRole("button", { name: "Tentar de novo" })
      ).toBeNull()
    })

    it("salva a opção escolhida e libera o pagamento", async () => {
      saveShippingAction.mockResolvedValue({ ok: true })
      renderForm(atShipping)

      expect(finalize()).toBeDisabled()
      fireEvent.click(
        within(section("Frete")).getByRole("button", { name: "Continuar" })
      )

      await waitFor(() => expect(finalize()).toBeEnabled())
      expect(saveShippingAction).toHaveBeenCalledWith("so_test")
      expect(
        within(section("Pagamento")).getByRole("radio", {
          name: "Mercado Pago",
        })
      ).toBeChecked()
    })
  })

  describe("Pagar com Mercado Pago", () => {
    it("desabilita ao enviar e dois cliques chamam a conclusão uma vez", async () => {
      // O pedido criado redireciona: a ação não volta.
      payWithMercadoPagoAction.mockReturnValue(new Promise(() => {}))
      renderForm(complete)

      const button = finalize()
      // Os dois cliques antes de o React re-renderizar o botão desligado.
      act(() => {
        button.click()
        button.click()
      })

      expect(payWithMercadoPagoAction).toHaveBeenCalledTimes(1)
      await waitFor(() => expect(button).toBeDisabled())
      expect(
        screen.getByRole("button", { name: "Editar contato" })
      ).toBeDisabled()
    })

    it("recusa do servidor aparece no topo com o texto dele, sem perder o formulário", async () => {
      const message =
        "A quantidade disponível de Caixa kraft é 40 caixas."
      payWithMercadoPagoAction.mockResolvedValue({ ok: false, message })
      const { container } = renderForm(complete)

      fireEvent.click(finalize())

      const alert = await screen.findByText(message)
      // No topo: antes de qualquer seção.
      expect(
        alert.compareDocumentPosition(section("Contato")) &
          Node.DOCUMENT_POSITION_FOLLOWING
      ).toBeTruthy()
      expect(container.firstElementChild?.firstElementChild).toContainElement(
        alert
      )
      expect(finalize()).toBeEnabled()

      fireEvent.click(screen.getByRole("button", { name: "Editar entrega" }))
      expect(screen.getByLabelText("Rua")).toHaveValue("Avenida Paulista")
      expect(screen.getByLabelText("Número")).toHaveValue("1000")
    })

    it("redirecionando: sem erro na tela e botão travado", async () => {
      payWithMercadoPagoAction.mockImplementation(async () =>
        redirect("https://mp.example/checkout/1")
      )
      renderForm(complete)

      await act(async () => {
        fireEvent.click(finalize())
      })

      expect(screen.queryByRole("alert")).toBeNull()
      expect(finalize()).toBeDisabled()

      // Voltar do Mercado Pago pelo navegador (bfcache) libera o botão.
      act(() => {
        window.dispatchEvent(
          Object.assign(new Event("pageshow"), { persisted: true })
        )
      })
      expect(finalize()).toBeEnabled()
    })

    it("ação que falha na rede mostra a mensagem fixa de pagamento", async () => {
      payWithMercadoPagoAction.mockRejectedValue(new Error("Failed to fetch"))
      renderForm(complete)

      await act(async () => {
        fireEvent.click(finalize())
      })

      expect(
        await screen.findByText("Não foi possível concluir o pagamento. Tente de novo.")
      ).toBeInTheDocument()
    })
  })
})
