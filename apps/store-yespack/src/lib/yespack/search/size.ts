import { formatMeasure } from "@lib/yespack/measure"

/** Chave de medida do índice: `LxWxH` em cm, como `8x8x3` ou `15.5x12x4`. */
export const SIZE_KEY = /^\d+(\.\d+)?x\d+(\.\d+)?x\d+(\.\d+)?$/

const sides = (key: string): [number, number, number] | null => {
  if (!SIZE_KEY.test(key)) {
    return null
  }

  const [length, width, height] = key.split("x").map(Number)

  return [length, width, height]
}

/** `"15.5x12x4"` → `"15,5×12×4 cm"`, o mesmo texto do card. */
export function sizeLabel(key: string): string {
  const dims = sides(key)

  return dims
    ? formatMeasure({ length: dims[0], width: dims[1], height: dims[2] }) ?? key
    : key
}

/** Volume em cm³, para ordenar as medidas; chave inválida vai para o fim. */
export function sizeVolume(key: string): number {
  const dims = sides(key)

  return dims ? dims[0] * dims[1] * dims[2] : Number.POSITIVE_INFINITY
}
