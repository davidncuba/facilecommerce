import {
  attributeKindForOption,
  attributeOptionError,
  canonicalValue,
  checkOptionValues,
  normalizeLabel,
  optionLockedError,
} from "../product-specs/attribute-options"

const map = { color: "Cor", window_type: "Visor" }

describe("normalizeLabel", () => {
  it("tira acento, caixa e espaços repetidos", () => {
    expect(normalizeLabel("  Kráft   Natural ")).toBe(normalizeLabel("kraft natural"))
  })
})

describe("attributeKindForOption", () => {
  it("reconhece os títulos do perfil sem caixa nem acento", () => {
    expect(attributeKindForOption("cor", map)).toBe("color")
    expect(attributeKindForOption("VISOR", map)).toBe("window_type")
    expect(attributeKindForOption("Tamanho", map)).toBeNull()
  })
  it("sem mapa no perfil não há opção de Atributo", () => {
    expect(attributeKindForOption("Cor", undefined)).toBeNull()
  })
})

describe("canonicalValue", () => {
  it("devolve o rótulo da lista igual ao valor", () => {
    expect(canonicalValue("kráft", [{ label: "Kraft" }])).toBe("Kraft")
    expect(canonicalValue("Azul", [{ label: "Kraft" }])).toBeNull()
  })
})

describe("mensagens", () => {
  it("valor fora da lista", () => {
    expect(attributeOptionError("color", "Azul petróleo")).toBe(
      'A cor "Azul petróleo" não está na lista de Atributos. Cadastre em Atributos ou escolha um valor da lista.'
    )
    expect(attributeOptionError("window_type", "Janela")).toBe(
      'O visor "Janela" não está na lista de Atributos. Cadastre em Atributos ou escolha um valor da lista.'
    )
  })
  it("ficha presa à opção", () => {
    expect(optionLockedError("color", "Cor")).toBe(
      "A cor desta variante vem da opção Cor. Altere a opção do produto."
    )
    expect(optionLockedError("window_type", "Visor")).toBe(
      "O visor desta variante vem da opção Visor. Altere a opção do produto."
    )
  })
})

describe("checkOptionValues", () => {
  const active = {
    color: [{ label: "Kraft" }, { label: "Branco" }],
    window_type: [{ label: "Com visor" }],
  }

  it("troca o valor pelo rótulo e ignora opções comuns", () => {
    const result = checkOptionValues(
      [
        {
          title: "Cor",
          values: [
            { id: "v1", value: "kráft" },
            { id: "v2", value: "Branco" },
          ],
        },
        { title: "Tamanho", values: [{ id: "v3", value: "Qualquer" }] },
      ],
      map,
      active
    )
    expect(result).toEqual({ renames: [{ id: "v1", value: "Kraft" }] })
  })

  it("recusa um valor fora da lista", () => {
    const result = checkOptionValues(
      [{ title: "visor", values: [{ id: "v1", value: "Janela" }] }],
      map,
      active
    )
    expect(result).toEqual({ message: attributeOptionError("window_type", "Janela") })
  })
})
