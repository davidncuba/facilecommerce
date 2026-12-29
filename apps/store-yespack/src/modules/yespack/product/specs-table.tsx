import { formatMeasure } from "@lib/yespack/measure"
import type { VariantSpecView } from "@lib/yespack/specs"

const boxes = (n: number) => `${n} ${n === 1 ? "caixa" : "caixas"}`

/** Linhas com valor, na ordem da página; linha sem valor não aparece. */
export function specRows(spec: VariantSpecView): [string, string][] {
  const rows: [string, string | null][] = [
    ["Medidas da caixa montada", formatMeasure(spec.assembled)],
    ["Medidas para envio", formatMeasure(spec.shipping)],
    ["Material", spec.material],
    ["Gramatura", spec.grammageGsm ? `${spec.grammageGsm} g/m²` : null],
    ["Cor", spec.color],
    ["Visor", spec.windowType],
    [
      "Prazo de produção",
      spec.productionDays
        ? `${spec.productionDays} ${
            spec.productionDays === 1 ? "dia útil" : "dias úteis"
          }`
        : null,
    ],
    ["Pedido mínimo", boxes(spec.minQuantity)],
    ["Vendido em múltiplos de", boxes(spec.stepQuantity)],
  ]

  return rows.filter((row): row is [string, string] => Boolean(row[1]))
}

/** Especificações resolvidas da variante escolhida. */
export default function SpecsTable({ spec }: { spec: VariantSpecView }) {
  const rows = specRows(spec)

  return (
    <section aria-labelledby="especificacoes" className="flex flex-col gap-3">
      <h2 id="especificacoes" className="font-heading text-lg font-bold">
        Especificações
      </h2>
      <dl className="divide-y divide-border rounded-md border border-border text-sm">
        {rows.map(([label, value]) => (
          <div
            key={label}
            className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-3 px-3 py-2"
          >
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="font-medium tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
