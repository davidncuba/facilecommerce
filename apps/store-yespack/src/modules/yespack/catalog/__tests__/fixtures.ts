import type { CatalogFilters } from "@lib/yespack/search/params"
import type { FacetGroups, FacetOption } from "@lib/yespack/search/query"

export const EMPTY: CatalogFilters = {
  q: null,
  categoria: [],
  medida: [],
  material: [],
  cor: [],
  visor: [],
  ordem: "novidades",
  page: 1,
}

const option = (
  value: string,
  label: string,
  count: number,
  selected = false
): FacetOption => ({ value, label, count, selected })

/** Kraft e Com visor escolhidos. */
export const CHOSEN: CatalogFilters = {
  ...EMPTY,
  material: ["kraft"],
  visor: ["com-visor"],
}

export const GROUPS: FacetGroups = {
  category_ids: [option("caixas", "Caixas", 9)],
  size: [option("8x8x3", "8×8×3 cm", 3)],
  material: [option("duplex", "Duplex", 4), option("kraft", "Kraft", 7)],
  color: [option("branca", "Branca", 2)],
  window_type: [option("com-visor", "Com visor", 5)],
}

export const CHOSEN_GROUPS: FacetGroups = {
  ...GROUPS,
  material: [option("duplex", "Duplex", 4), option("kraft", "Kraft", 7, true)],
  window_type: [option("com-visor", "Com visor", 5, true)],
}
