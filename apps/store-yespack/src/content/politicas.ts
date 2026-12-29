import type { ContentSection } from "./sobre"

// Textos provisórios: os reais, principalmente os jurídicos, vêm do
// responsável antes do lançamento. Nada aqui é uma regra valendo; cada título
// leva [FICTÍCIO]. Sem telefone, e-mail, endereço, CNPJ ou WhatsApp.
export type Politica = {
  slug: "privacidade" | "entregas" | "trocas" | "condicoes"
  title: string
  description: string
  intro: string
  sections: ContentSection[]
}

const DRAFT =
  "[FICTÍCIO] Texto provisório, sem valor de regra. A versão definitiva será publicada antes do lançamento da loja."

export const POLITICAS: Politica[] = [
  {
    slug: "privacidade",
    title: "[FICTÍCIO] Política de privacidade",
    description:
      "Como a loja Yespack trata os dados de quem compra e de quem pede orçamento.",
    intro: DRAFT,
    sections: [
      {
        heading: "Dados coletados",
        body: [
          "[FICTÍCIO] Aqui entra a lista dos dados pedidos no carrinho, no checkout e no formulário de Personalizadas.",
        ],
      },
      {
        heading: "Uso dos dados",
        body: [
          "[FICTÍCIO] Aqui entra para que cada dado é usado, por quanto tempo é guardado e com quem pode ser compartilhado.",
        ],
      },
      {
        heading: "Seus direitos",
        body: [
          "[FICTÍCIO] Aqui entra como pedir acesso, correção ou exclusão dos seus dados.",
        ],
      },
    ],
  },
  {
    slug: "entregas",
    title: "[FICTÍCIO] Entregas",
    description:
      "Prazos, formas de envio e acompanhamento dos pedidos da loja Yespack.",
    intro: DRAFT,
    sections: [
      {
        heading: "Prazos",
        body: [
          "[FICTÍCIO] Aqui entram o prazo de produção e o prazo de entrega, que somados dão a data prevista.",
        ],
      },
      {
        heading: "Frete",
        body: [
          "[FICTÍCIO] Aqui entra como o frete é calculado e quais regiões são atendidas.",
        ],
      },
      {
        heading: "Acompanhamento",
        body: [
          "[FICTÍCIO] Aqui entra como acompanhar o pedido depois do envio.",
        ],
      },
    ],
  },
  {
    slug: "trocas",
    title: "[FICTÍCIO] Trocas e devoluções",
    description: "Como pedir troca ou devolução de um pedido da loja Yespack.",
    intro: DRAFT,
    sections: [
      {
        heading: "Quando é possível",
        body: [
          "[FICTÍCIO] Aqui entram os casos em que a troca ou a devolução é aceita e o prazo para pedir.",
        ],
      },
      {
        heading: "Como pedir",
        body: [
          "[FICTÍCIO] Aqui entra o passo a passo para pedir a troca ou a devolução.",
        ],
      },
      {
        heading: "Personalizadas",
        body: [
          "[FICTÍCIO] Aqui entram as regras para caixas feitas sob encomenda.",
        ],
      },
    ],
  },
  {
    slug: "condicoes",
    title: "[FICTÍCIO] Condições de venda",
    description:
      "Preços, quantidades, pagamento e atendimento da loja Yespack.",
    intro: DRAFT,
    sections: [
      {
        heading: "Preços e quantidades",
        body: [
          "[FICTÍCIO] Aqui entram as regras de preço por caixa, quantidade mínima e múltiplo de venda.",
        ],
      },
      {
        heading: "Pagamento",
        body: ["[FICTÍCIO] Aqui entram as formas de pagamento aceitas."],
      },
      {
        heading: "Atendimento",
        body: [
          "[FICTÍCIO] Aqui entram os canais e os horários de atendimento.",
        ],
      },
    ],
  },
]

export const getPolitica = (slug: string): Politica | undefined =>
  POLITICAS.find((politica) => politica.slug === slug)
