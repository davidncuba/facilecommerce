import { Button } from "@facilecommerce/ui/components/button"
import { DimensionLine } from "@facilecommerce/ui/components/dimension-line"
import { Input } from "@facilecommerce/ui/components/input"
import { Label } from "@facilecommerce/ui/components/label"
import { OptionGroup } from "@facilecommerce/ui/components/option-group"
import { Price } from "@facilecommerce/ui/components/price"
import { ProductCard } from "@facilecommerce/ui/components/product-card"
import { SwatchPicker } from "@facilecommerce/ui/components/swatch-picker"
import { ShoppingBasket } from "lucide-react"
import { Block, GBP, logo, Section, SLOGAN, tokens } from "./shared"

const { neutral, lilac, coral } = tokens.colors.scales
const noop = () => {}

export const COLOURS = [
  { value: "navy", label: "Navy", hex: neutral["900"] },
  { value: "lilac", label: "Lilac", hex: lilac["300"] },
  { value: "coral", label: "Coral", hex: coral["400"] },
  { value: "white", label: "White", hex: "#FFFFFF" },
]
export const FINISHES = [
  { value: "standard", label: "Standard" },
  { value: "nfc", label: "With NFC" },
]

export function Header() {
  return (
    <div className="flex h-16 items-center gap-8 px-4">
      <img src={logo("horizontal")} alt="MakeCub" className="h-8 w-auto" />
      <ul className="hidden gap-6 text-sm font-semibold sm:flex">
        {["Products", "Design", "Business", "Help"].map((item) => <li key={item}>{item}</li>)}
      </ul>
      <Button variant="ghost" size="icon" aria-label="Basket" className="ml-auto">
        <ShoppingBasket className="size-5" aria-hidden />
      </Button>
    </div>
  )
}

export function Footer() {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg bg-neutral-900 p-6 text-sm text-white">
      <img src={logo("horizontal-reversed")} alt="MakeCub" className="h-8 w-auto" />
      <p>{SLOGAN}</p>
    </div>
  )
}

/** Desenho ilustrativo do chaveiro; a prévia real virá do configurador. */
const Keyring = () => (
  <svg viewBox="10 40 620 240" role="img" aria-label="[SAMPLE] Navy keyring with the name Lorena in lilac" className="w-full">
    <circle cx="75" cy="105" r="50" fill="none" stroke={neutral["400"]} strokeWidth="9" />
    <circle cx="106" cy="172" r="21" fill="none" stroke={neutral["900"]} strokeWidth="18" />
    <text
      x="132"
      y="226"
      textLength="450"
      lengthAdjust="spacingAndGlyphs"
      fontFamily="var(--font-heading)"
      fontWeight="800"
      fontSize="140"
      fill={lilac["300"]}
      stroke={neutral["900"]}
      strokeWidth="42"
      strokeLinejoin="round"
      paintOrder="stroke"
    >
      Lorena
    </text>
  </svg>
)

const PRODUCTS = [
  ["[SAMPLE] Name keyring", "From 60 mm", 6.99],
  ["[SAMPLE] NFC logo keyring", "Links to your website", 12.99],
  ["[SAMPLE] Letter with name", "150 mm tall", 24.99],
  ["[SAMPLE] Counter QR stand", "For shops and cafes", 19.99],
] as const

export function Example() {
  return (
    <Section id="example" title="Example screens" lead="Built only with the design system. Products, prices and images are [SAMPLE].">
      <Block title="Design a keyring">
        <div className="flex flex-col gap-4 rounded-xl border border-border p-2 sm:p-4">
          <Header />
          <div className="grid items-center gap-6 p-2 lg:grid-cols-[1fr_18rem]">
            <div className="flex min-w-0 flex-col gap-6">
              <div>
                <h4 className="text-5xl leading-none font-bold tracking-tight">Make it yours.</h4>
                <p className="mt-3 text-muted-foreground">Type a name, pick your colours and see it before you buy.</p>
              </div>
              <div className="flex flex-col gap-6 rounded-xl border border-border bg-secondary px-6 py-10">
                <Keyring />
                <DimensionLine valueMm={78} label="Width" locale="en-GB" />
              </div>
            </div>
            <div className="flex min-w-0 flex-col gap-5 rounded-xl border border-border bg-card p-6 shadow-md">
              <h4 className="text-xl font-bold">[SAMPLE] Name keyring</h4>
              <div className="flex flex-col gap-2">
                <Label htmlFor="example-name">Name</Label>
                <Input id="example-name" defaultValue="Lorena" />
              </div>
              <SwatchPicker label="Colour" options={COLOURS} value="navy" onValueChange={noop} />
              <OptionGroup label="Finish" options={FINISHES} value="standard" onValueChange={noop} />
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Price amount={6.99} {...GBP} />
                <Button size="lg">Add to basket</Button>
              </div>
            </div>
          </div>
          <Footer />
        </div>
      </Block>

      <Block title="Listing">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {PRODUCTS.map(([title, subtitle, price]) => (
            <ProductCard key={title} href="#example" title={title} subtitle={subtitle} imageAlt="" price={price} {...GBP} />
          ))}
        </div>
      </Block>
    </Section>
  )
}
