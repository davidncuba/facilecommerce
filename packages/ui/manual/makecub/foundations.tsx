import { Check, Gift, KeyRound, Search, ShoppingBasket, Truck, UserRound } from "lucide-react"
import { Block, Section, Table, tokens } from "./shared"

const TYPE = [
  ["Display", "Outfit", "text-4xl font-heading font-bold", "36 / 40px", "700", "Make it yours."],
  ["Heading", "Outfit", "text-xl font-heading font-bold", "20 / 28px", "700", "Name keyring"],
  ["Body", "Figtree", "text-base", "16 / 24px", "400", "Type a name and pick your colours."],
  ["Caption", "Figtree", "text-xs text-muted-foreground", "12 / 16px", "400", "78 x 24 x 4 mm"],
  ["Price", "Outfit", "text-lg font-heading font-bold tabular-nums", "18 / 28px", "700", "£6.99"],
  ["Bulk price", "Outfit", "text-sm font-heading font-bold text-wholesale tabular-nums", "14 / 20px", "700", "Bulk price: £4.99"],
] as const

export function Typography() {
  return (
    <Section
      id="typography"
      title="Typography"
      lead={`Headings, buttons and prices in ${tokens.fonts.heading}. Body text in ${tokens.fonts.body}. Prices always use tabular figures.`}
    >
      <Table head={["Style", "Sample", "Font", "Size / line", "Weight"]}>
        {TYPE.map(([name, font, className, size, weight, sample]) => (
          <tr key={name}>
            <td className="font-medium">{name}</td>
            <td><span className={className}>{sample}</span></td>
            <td>{font}</td>
            <td className="whitespace-nowrap">{size}</td>
            <td>{weight}</td>
          </tr>
        ))}
      </Table>
    </Section>
  )
}

const SPACES = [
  [1, "w-1"], [2, "w-2"], [3, "w-3"], [4, "w-4"], [6, "w-6"],
  [8, "w-8"], [10, "w-10"], [12, "w-12"], [16, "w-16"],
] as const

const { base } = tokens.radius
const RADII = [
  ["sm", base - 2, "rounded-sm", "Badges"],
  ["md", base, "rounded-md", "Buttons and fields"],
  ["lg", base + 2, "rounded-lg", "Cards and alerts"],
  ["xl", base + 6, "rounded-xl", "Panels and product stage"],
] as const

export function Spacing() {
  return (
    <Section
      id="spacing"
      title="Spacing and shape"
      lead="A 4px grid, rounded corners, fine borders and one soft shadow. Design for the phone first."
    >
      <Block title="Spacing">
        <ul className="flex flex-col gap-2">
          {SPACES.map(([step, width]) => (
            <li key={step} className="flex items-center gap-3 text-sm">
              <span className="w-20 tabular-nums">{step} = {step * 4}px</span>
              <span className={`h-3 ${width} bg-lilac-400`} />
            </li>
          ))}
        </ul>
      </Block>
      <Block title="Radius">
        <div className="flex flex-wrap gap-6">
          {RADII.map(([name, px, className, use]) => (
            <figure key={name} className="flex w-28 flex-col gap-2">
              <div className={`size-20 border border-input bg-card ${className}`} />
              <figcaption className="text-xs text-muted-foreground">{name}: {px}px<br />{use}</figcaption>
            </figure>
          ))}
        </div>
      </Block>
      <Block title="Shadow">
        <div className="flex flex-wrap gap-6">
          {([["sm", "shadow-sm"], ["md", "shadow-md"]] as const).map(([name, className]) => (
            <figure key={name} className="flex flex-col gap-2">
              <div className={`h-20 w-40 rounded-lg border border-border bg-card ${className}`} />
              <figcaption className="text-xs text-muted-foreground">
                {name}: <code>{tokens.shadows[name]}</code>
              </figcaption>
            </figure>
          ))}
        </div>
      </Block>
    </Section>
  )
}

const ICONS = [ShoppingBasket, Search, UserRound, KeyRound, Gift, Truck, Check]
const SIZES = [
  [16, "size-4", "Inside buttons and badges"],
  [20, "size-5", "Header"],
  [24, "size-6", "Highlights and empty states"],
] as const

export function Icons() {
  return (
    <Section id="icons" title="Icons" lead="Lucide, 2px stroke, at 16, 20 and 24px.">
      {SIZES.map(([px, className, use]) => (
        <div key={px} className="flex flex-wrap items-center gap-4">
          <span className="w-56 text-sm text-muted-foreground">{px}px: {use}</span>
          {ICONS.map((Icon, index) => (
            <Icon key={index} className={className} aria-hidden />
          ))}
        </div>
      ))}
    </Section>
  )
}
