// Texto provisório: o responsável manda o real antes do lançamento. Tudo aqui
// é fictício e fica marcado [FICTÍCIO] até lá. Sem telefone, e-mail,
// endereço, CNPJ ou WhatsApp.
export type ContentSection = { heading: string; body: string[] }

export const SOBRE: {
  title: string
  intro: string
  sections: ContentSection[]
} = {
  title: "[FICTÍCIO] Sobre a Yespack",
  intro:
    "[FICTÍCIO] Texto provisório. A versão definitiva desta página ainda será escrita.",
  sections: [
    {
      heading: "Fabricação própria",
      body: [
        "[FICTÍCIO] Aqui entra a descrição da fábrica: como as embalagens são produzidas, do corte ao acabamento.",
        "[FICTÍCIO] Aqui entram os materiais usados e os cuidados com a qualidade de cada lote.",
      ],
    },
    {
      heading: "Nossa história",
      body: [
        "[FICTÍCIO] Aqui entra a história da Yespack: como começou e como chegou às embalagens para confeitaria e presentes.",
      ],
    },
    {
      heading: "Contato",
      body: [
        "[FICTÍCIO] Os canais de contato serão publicados aqui. Enquanto isso, para orçamentos e caixas com a sua marca, use o formulário de Personalizadas.",
      ],
    },
  ],
}
