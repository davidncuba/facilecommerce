import { render, screen } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

const notFound = vi.fn(() => {
  throw new Error("NEXT_NOT_FOUND")
})

vi.mock("next/navigation", () => ({ notFound: () => notFound() }))

const { POLITICAS, getPolitica } = await import("../politicas")
const { SOBRE } = await import("../sobre")
const PoliticaPage = (await import("../../app/(loja)/politicas/[slug]/page"))
  .default
const { generateStaticParams, generateMetadata } = await import(
  "../../app/(loja)/politicas/[slug]/page"
)
const SobrePage = (await import("../../app/(loja)/sobre/page")).default

const TITLES = {
  privacidade: "Política de privacidade",
  entregas: "Entregas",
  trocas: "Trocas e devoluções",
  condicoes: "Condições de venda",
}

const allText = [
  SOBRE.title,
  ...SOBRE.sections.flatMap((section) => [section.heading, ...section.body]),
  ...POLITICAS.flatMap((politica) => [
    politica.title,
    politica.intro,
    ...politica.sections.flatMap((section) => [
      section.heading,
      ...section.body,
    ]),
  ]),
].join("\n")

const params = (slug: string) => ({ params: Promise.resolve({ slug }) })

describe("conteúdo de Sobre e Políticas", () => {
  it("tem as quatro políticas com os títulos da spec e [FICTÍCIO]", () => {
    expect(Object.fromEntries(POLITICAS.map((p) => [p.slug, p.title]))).toEqual(
      Object.fromEntries(
        Object.entries(TITLES).map(([slug, title]) => [
          slug,
          `[FICTÍCIO] ${title}`,
        ])
      )
    )
    expect(SOBRE.title).toContain("[FICTÍCIO]")
  })

  it("não traz WhatsApp, telefone, CNPJ, e-mail nem endereço", () => {
    expect(allText).not.toMatch(/whats/i)
    expect(allText).not.toMatch(/cnpj/i)
    expect(allText).not.toMatch(/@/)
    expect(allText).not.toMatch(/\d{4,}/)
    expect(allText).not.toMatch(/\b(rua|avenida|av\.)\s/i)
  })

  it("slug desconhecido não tem política", () => {
    expect(getPolitica("x")).toBeUndefined()
  })
})

describe("páginas", () => {
  it("gera as quatro políticas", async () => {
    expect(await generateStaticParams()).toEqual(
      Object.keys(TITLES).map((slug) => ({ slug }))
    )
  })

  it("mostra a política com o título [FICTÍCIO]", async () => {
    render(await PoliticaPage(params("trocas")))

    expect(
      screen.getByRole("heading", {
        level: 1,
        name: "[FICTÍCIO] Trocas e devoluções",
      })
    ).toBeInTheDocument()
  })

  it("/politicas/x é 404", async () => {
    await expect(PoliticaPage(params("x"))).rejects.toThrow("NEXT_NOT_FOUND")
    expect(notFound).toHaveBeenCalled()
  })

  it("metadata da política usa o título, com a marca de fictício", async () => {
    const metadata = await generateMetadata(params("entregas"))
    expect(metadata.title).toBe("[FICTÍCIO] Entregas")
    expect(metadata.description).toEqual(expect.any(String))
  })

  it("Sobre mostra o título [FICTÍCIO]", () => {
    render(<SobrePage />)

    expect(
      screen.getByRole("heading", { level: 1, name: SOBRE.title })
    ).toBeInTheDocument()
    expect(
      screen.getByRole("link", { name: "Pedir orçamento" })
    ).toHaveAttribute("href", "/personalizadas")
  })
})
