import { toSpecFacets } from "../../search/helpers/spec-facets"

const attr = (slug: string, label: string, status = "active") => ({
  id: `attrval_${slug}`,
  slug,
  label,
  status,
})

const kraft = attr("kraft", "Kraft")
const duplex = attr("duplex", "Duplex")
const branco = attr("branco", "Branco")

const measures = (
  assembled_length_cm: number | null,
  assembled_width_cm: number | null,
  assembled_height_cm: number | null
) => ({ assembled_length_cm, assembled_width_cm, assembled_height_cm })

describe("toSpecFacets", () => {
  it("resolve cada variante sobre o produto, sem repetir", () => {
    const facets = toSpecFacets({
      product_spec: { material: kraft },
      variants: [
        { variant_spec: null },
        { variant_spec: { material: duplex, color: branco } },
        { variant_spec: { material: kraft } },
      ],
    })

    expect(facets.material).toEqual(["kraft", "duplex"])
    expect(facets.color).toEqual(["branco"])
    expect(facets.window_type).toEqual([])
    expect(facets.spec_labels).toBe("Kraft Duplex Branco")
  })

  it("monta a medida C x L x A em cm, sem zeros à direita e sem repetir", () => {
    expect(
      toSpecFacets({
        variants: [{ variant_spec: measures(15.5, 12, 4) }],
      }).size
    ).toEqual(["15.5x12x4"])

    expect(
      toSpecFacets({
        product_spec: measures(8, 8, 3),
        variants: [{ variant_spec: null }, { variant_spec: measures(8, 8, 3) }],
      }).size
    ).toEqual(["8x8x3"])
  })

  it("deixa de fora a variante sem uma das medidas", () => {
    const facets = toSpecFacets({
      product_spec: measures(10, 10, null),
      variants: [
        { variant_spec: null },
        { variant_spec: { assembled_height_cm: 5 } },
      ],
    })

    expect(facets.size).toEqual(["10x10x5"])
  })

  it("ignora Atributo a revisar", () => {
    const facets = toSpecFacets({
      product_spec: {
        material: kraft,
        color: attr("azul", "Azul", "review"),
        window_type: attr("com-visor", "Com visor", "review"),
      },
      variants: [{ variant_spec: null }],
    })

    expect(facets.material).toEqual(["kraft"])
    expect(facets.color).toEqual([])
    expect(facets.window_type).toEqual([])
    expect(facets.spec_labels).toBe("Kraft")
  })

  it("sem ficha, listas vazias", () => {
    const empty = {
      material: [],
      color: [],
      window_type: [],
      size: [],
      spec_labels: "",
    }

    expect(toSpecFacets({ variants: [{ variant_spec: null }] })).toEqual(empty)
    expect(toSpecFacets({ product_spec: null, variants: null })).toEqual(empty)
  })
})
