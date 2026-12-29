import type { ReactNode } from "react"
import { readFileSync } from "node:fs"
import { StoreTokens } from "../tokens/schema"
import yespackJson from "../tokens/yespack.json"

export const tokens = StoreTokens.parse(yespackJson)

export const SLOGAN = "Embalagens que valorizam o seu produto."
export const POSITIONING =
  "embalagem bonita que valoriza a sua marca, com preço de fábrica"

export const logo = (name: string) => {
  const svg = readFileSync(
    new URL(`../../../docs/brand/yespack/logo/yespack-${name}.svg`, import.meta.url)
  )

  return `data:image/svg+xml;base64,${svg.toString("base64")}`
}

/** Foco estático: as mesmas classes do focus-visible dos componentes. */
export const FOCUS =
  "ring-2 ring-ring ring-offset-2 ring-offset-background"

export function Section({
  id,
  title,
  lead,
  children,
}: {
  id: string
  title: string
  lead?: ReactNode
  children: ReactNode
}) {
  return (
    <section id={id} className="flex scroll-mt-6 flex-col gap-8 py-12">
      <header className="flex max-w-2xl flex-col gap-2 border-b border-border pb-4">
        <h2 className="text-3xl font-extrabold">{title}</h2>
        {lead && <p className="text-muted-foreground">{lead}</p>}
      </header>
      {children}
    </section>
  )
}

export function Block({
  title,
  note,
  children,
}: {
  title: string
  note?: ReactNode
  children: ReactNode
}) {
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <h3 className="text-xl font-bold">{title}</h3>
      {note && <p className="max-w-2xl text-sm text-muted-foreground">{note}</p>}
      {children}
    </div>
  )
}

export function State({
  label,
  children,
}: {
  label: string
  children: ReactNode
}) {
  return (
    <div className="flex min-w-0 flex-col items-start gap-2">
      {children}
      <span className="text-xs text-muted-foreground">{label}</span>
    </div>
  )
}

export const Row = ({ children }: { children: ReactNode }) => (
  <div className="flex flex-wrap items-end gap-6 rounded-lg border border-border p-4">
    {children}
  </div>
)

export function Table({
  head,
  children,
}: {
  head: string[]
  children: ReactNode
}) {
  return (
    <div className="overflow-x-auto rounded-lg border border-border">
      <table className="w-full text-left text-sm">
        <thead className="bg-muted text-muted-foreground">
          <tr>
            {head.map((cell) => (
              <th key={cell} scope="col" className="px-3 py-2 font-medium">
                {cell}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="[&_td]:border-t [&_td]:border-border [&_td]:px-3 [&_td]:py-2">
          {children}
        </tbody>
      </table>
    </div>
  )
}

export const Rules = ({ items }: { items: ReactNode[] }) => (
  <ul className="flex max-w-2xl list-disc flex-col gap-2 pl-5">
    {items.map((item, index) => (
      <li key={index}>{item}</li>
    ))}
  </ul>
)
