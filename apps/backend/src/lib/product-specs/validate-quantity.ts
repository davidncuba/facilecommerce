import type { ResolvedSpec } from "./resolve"

/** Regra de mínimo e múltiplo sobre a quantidade final no carrinho. */
export function validateQuantity(
  qty: number,
  spec: Pick<ResolvedSpec, "min_quantity" | "step_quantity">
): { ok: true } | { ok: false; message: string } {
  if (qty < spec.min_quantity) {
    return {
      ok: false,
      message: `A quantidade mínima deste produto é ${spec.min_quantity} caixas.`,
    }
  }
  if (qty % spec.step_quantity !== 0) {
    return {
      ok: false,
      message: `Este produto é vendido em múltiplos de ${spec.step_quantity} caixas.`,
    }
  }
  return { ok: true }
}
