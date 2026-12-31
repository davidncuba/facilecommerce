import { round2 } from "../wholesale/compute"

export type ShippingUnit = {
  variant_id: string
  quantity: number
  length_cm: number | null
  width_cm: number | null
  thickness_cm: number | null
  weight_g: number | null
  grammage_gsm: number | null
  unit_price: number
  production_days: number | null
}

export type Volume = {
  weight_kg: number
  length_cm: number
  width_cm: number
  height_cm: number
  insurance_value: number
}

export type VolumesResult =
  | { ok: true; volumes: Volume[]; production_days: number }
  | { ok: false; missing_variant_ids: string[] }

export const MAX_VOLUME_KG = 30

// somas em inteiros (miligramas e micrometros) para que o erro de ponto
// flutuante não suba um quilo ou um centímetro no arredondamento
const MG_PER_KG = 1_000_000
const UM_PER_CM = 10_000
const MAX_VOLUME_MG = MAX_VOLUME_KG * MG_PER_KG

type Item = {
  weight_mg: number
  quantity: number
  length_cm: number
  width_cm: number
  thickness_um: number
}

type Box = {
  weight_mg: number
  length_cm: number
  width_cm: number
  height_um: number
}

export function unitWeightGrams(
  u: Pick<
    ShippingUnit,
    "weight_g" | "length_cm" | "width_cm" | "grammage_gsm"
  >
): number | null {
  const grams =
    u.weight_g && u.weight_g > 0
      ? u.weight_g
      : ((u.length_cm ?? 0) *
          (u.width_cm ?? 0) *
          (u.grammage_gsm ?? 0)) /
        10_000

  return grams > 0 ? Math.round(grams * 1000) / 1000 : null
}

// unidades da mais pesada para a mais leve, sempre no volume mais leve
function distribute(items: Item[], count: number): Box[] {
  const boxes: Box[] = Array.from({ length: count }, () => ({
    weight_mg: 0,
    length_cm: 0,
    width_cm: 0,
    height_um: 0,
  }))

  for (const item of items) {
    for (let i = 0; i < item.quantity; i++) {
      const box = boxes.reduce((a, b) => (b.weight_mg < a.weight_mg ? b : a))
      box.weight_mg += item.weight_mg
      box.height_um += item.thickness_um
      box.length_cm = Math.max(box.length_cm, item.length_cm)
      box.width_cm = Math.max(box.width_cm, item.width_cm)
    }
  }

  return boxes
}

export function buildVolumes(units: ShippingUnit[]): VolumesResult {
  const items: Item[] = []
  const missing = new Set<string>()

  for (const u of units) {
    const grams = unitWeightGrams(u)
    const weight_mg = Math.round((grams ?? 0) * 1000)

    if (
      !u.length_cm ||
      !u.width_cm ||
      !weight_mg ||
      weight_mg > MAX_VOLUME_MG
    ) {
      missing.add(u.variant_id)
      continue
    }

    items.push({
      weight_mg,
      quantity: u.quantity,
      length_cm: u.length_cm,
      width_cm: u.width_cm,
      thickness_um: Math.round((u.thickness_cm ?? 0) * UM_PER_CM),
    })
  }

  if (missing.size) {
    return { ok: false, missing_variant_ids: [...missing] }
  }

  items.sort((a, b) => b.weight_mg - a.weight_mg)

  const total_mg = items.reduce((sum, i) => sum + i.weight_mg * i.quantity, 0)
  let count = Math.ceil(total_mg / MAX_VOLUME_MG)
  let boxes = distribute(items, count)

  // o limite é inteiro, então passar dele arredondado é o mesmo que passar dele
  while (boxes.some((box) => box.weight_mg > MAX_VOLUME_MG)) {
    boxes = distribute(items, ++count)
  }

  const value = round2(
    units.reduce((sum, u) => sum + u.unit_price * u.quantity, 0)
  )
  let insured = 0

  const volumes = boxes.map((box, index) => {
    // parte do valor proporcional ao peso; o último absorve o arredondamento
    const insurance_value =
      index === boxes.length - 1
        ? round2(value - insured)
        : round2((value * box.weight_mg) / total_mg)
    insured = round2(insured + insurance_value)

    return {
      weight_kg: Math.ceil(box.weight_mg / MG_PER_KG),
      length_cm: box.length_cm,
      width_cm: box.width_cm,
      height_cm: Math.max(1, Math.ceil(box.height_um / UM_PER_CM)),
      insurance_value,
    }
  })

  return {
    ok: true,
    volumes,
    production_days: Math.max(0, ...units.map((u) => u.production_days ?? 0)),
  }
}
