import { Badge } from "@facilecommerce/ui/components/badge"
import { contrastRatio } from "@facilecommerce/ui/lib/contrast"
import type { StoreTokens } from "../../tokens/schema"
import { Table } from "./layout"

type Semantic = StoreTokens["colors"]["semantic"]
export type SemanticName = keyof Semantic
type Kind = StoreTokens["contrastPairs"][number]["kind"]

const MINIMUM: Record<Kind, number> = { text: 4.5, large: 3, graphic: 3 }

export function Scales({
  scales,
  names,
}: {
  scales: StoreTokens["colors"]["scales"]
  names: Record<string, string>
}) {
  return Object.keys(scales).map((name) => (
    <div key={name} className="flex flex-col gap-2">
      <h4 className="text-sm font-bold">{names[name]}</h4>
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-6 lg:grid-cols-11">
        {Object.entries(scales[name]).map(([step, hex]) => (
          <div key={step} className="overflow-hidden rounded-md border border-border">
            <div className="h-12" style={{ backgroundColor: hex }} />
            <div className="flex flex-col px-2 py-1 text-xs">
              <span className="font-medium">{step}</span>
              <code className="text-muted-foreground">{hex}</code>
            </div>
          </div>
        ))}
      </div>
    </div>
  ))
}

export function TokenTable({
  head,
  semantic,
  roles,
}: {
  head: string[]
  semantic: Semantic
  roles: Record<SemanticName, string>
}) {
  return (
    <Table head={head}>
      {(Object.keys(semantic) as SemanticName[]).map((name) => (
        <tr key={name}>
          <td>
            <div className="size-8 rounded-md border border-border" style={{ backgroundColor: semantic[name] }} />
          </td>
          <td><code>--{name}</code></td>
          <td><code>{semantic[name]}</code></td>
          <td>{roles[name]}</td>
        </tr>
      ))}
    </Table>
  )
}

export function ContrastTable({
  head,
  tokens,
  kinds,
  results,
  decimal,
}: {
  head: string[]
  tokens: StoreTokens
  kinds: Record<Kind, string>
  results: [pass: string, fail: string]
  decimal: string
}) {
  const { semantic } = tokens.colors
  const format = (value: number) => value.toFixed(2).replace(".", decimal)

  return (
    <Table head={head}>
      {tokens.contrastPairs.map(({ fg, bg, kind }) => {
        const ratio = contrastRatio(semantic[fg], semantic[bg])
        const minimum = MINIMUM[kind]

        return (
          <tr key={`${fg}/${bg}/${kind}`} data-pair={`${fg}/${bg}/${kind}`}>
            <td>
              <span
                className="inline-flex rounded-sm border border-border px-2 py-1 font-bold"
                style={{ color: semantic[fg], backgroundColor: semantic[bg] }}
              >
                {kind === "graphic" ? "■" : "Aa"}
              </span>
            </td>
            <td><code>{fg}</code> / <code>{bg}</code></td>
            <td>{kinds[kind]}</td>
            <td className="tabular-nums">{format(ratio)}:1</td>
            <td className="tabular-nums">{format(minimum)}:1</td>
            <td>
              {ratio >= minimum ? (
                <Badge variant="success">{results[0]}</Badge>
              ) : (
                <Badge variant="destructive">{results[1]}</Badge>
              )}
            </td>
          </tr>
        )
      })}
    </Table>
  )
}
