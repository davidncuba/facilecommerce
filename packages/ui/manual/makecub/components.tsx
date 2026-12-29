import { Alert, AlertDescription, AlertTitle } from "@facilecommerce/ui/components/alert"
import { Badge } from "@facilecommerce/ui/components/badge"
import { Button } from "@facilecommerce/ui/components/button"
import { DimensionLine } from "@facilecommerce/ui/components/dimension-line"
import { Input } from "@facilecommerce/ui/components/input"
import { Label } from "@facilecommerce/ui/components/label"
import { OptionGroup } from "@facilecommerce/ui/components/option-group"
import { Price } from "@facilecommerce/ui/components/price"
import { ProductCard } from "@facilecommerce/ui/components/product-card"
import { QuantitySelector } from "@facilecommerce/ui/components/quantity-selector"
import { Select, SelectTrigger, SelectValue } from "@facilecommerce/ui/components/select"
import { Skeleton } from "@facilecommerce/ui/components/skeleton"
import { SwatchPicker } from "@facilecommerce/ui/components/swatch-picker"
import { CircleCheckIcon, InfoIcon, OctagonXIcon, ShoppingBasket, TriangleAlertIcon } from "lucide-react"
import { COLOURS, FINISHES, Footer, Header } from "./example"
import { Block, FOCUS, GBP, Row, Section, State } from "./shared"

const noop = () => {}

const BUTTONS = [
  ["default", "Primary", "Add to basket", "brightness-90"],
  ["secondary", "Secondary", "See details", "brightness-95"],
  ["outline", "Outline", "Keep shopping", "bg-accent text-accent-foreground"],
  ["ghost", "Ghost", "Clear filters", "bg-accent text-accent-foreground"],
  ["link", "Link", "Delivery policy", "underline"],
  ["destructive", "Destructive", "Remove item", "brightness-90"],
] as const

const BADGES = [
  ["secondary", "Sold out"],
  ["outline", "With NFC"],
  ["wholesale", "Bulk price"],
  ["success", "Paid"],
  ["warning", "Awaiting payment"],
  ["destructive", "Payment failed"],
] as const

const TOASTS = [
  [CircleCheckIcon, "text-success", "Keyring added to your basket"],
  [InfoIcon, "text-ring", "Your design has been saved"],
  [TriangleAlertIcon, "text-warning", "Approve your design again after changes"],
  [OctagonXIcon, "text-destructive", "We could not add that. Please try again."],
] as const

function Field({ id, state, ...props }: React.ComponentProps<typeof Input> & { state: string }) {
  const error = props["aria-invalid"]

  return (
    <div className="flex w-56 flex-col gap-2">
      <Label htmlFor={id}>Name</Label>
      <Input id={id} placeholder="Lorena" aria-describedby={error ? `${id}-error` : undefined} {...props} />
      {error && (
        <p id={`${id}-error`} className="text-sm text-destructive">
          That name is too long. Try 10 characters or fewer.
        </p>
      )}
      <span className="text-xs text-muted-foreground">{state}</span>
    </div>
  )
}

export function Components() {
  return (
    <Section
      id="components"
      title="Components"
      lead="The real components from @facilecommerce/ui. Hover and focus are shown fixed, for reference."
    >
      <Block title="Button" note="Use one primary button per view.">
        {BUTTONS.map(([variant, name, label, hover]) => (
          <Row key={variant}>
            <span className="w-24 self-center text-sm font-medium">{name}</span>
            <State label="Default"><Button variant={variant}>{label}</Button></State>
            <State label="Hover"><Button variant={variant} className={hover}>{label}</Button></State>
            <State label="Focus"><Button variant={variant} className={FOCUS}>{label}</Button></State>
            <State label="Disabled"><Button variant={variant} disabled>{label}</Button></State>
          </Row>
        ))}
        <Row>
          <State label="Small"><Button size="sm">Edit</Button></State>
          <State label="Default"><Button>Start designing</Button></State>
          <State label="Large"><Button size="lg">Start designing</Button></State>
          <State label="Icon">
            <Button size="icon" variant="outline" aria-label="Basket"><ShoppingBasket aria-hidden /></Button>
          </State>
        </Row>
      </Block>

      <Block title="Colour picker" note="The chosen colour is always written next to the label. Every swatch has a border and an accessible name, and unavailable colours are struck through, not faded. Arrow keys move between options.">
        <Row>
          <State label="Default"><SwatchPicker label="Colour" options={COLOURS} value="navy" onValueChange={noop} /></State>
          <State label="White chosen, coral unavailable">
            <SwatchPicker
              label="Colour"
              options={COLOURS.map((colour) => ({ ...colour, disabled: colour.value === "coral" }))}
              value="white"
              onValueChange={noop}
            />
          </State>
        </Row>
      </Block>

      <Block title="Option group">
        <Row>
          <State label="Default"><OptionGroup label="Finish" options={FINISHES} value="standard" onValueChange={noop} /></State>
          <State label="One unavailable">
            <OptionGroup label="Finish" options={[FINISHES[0], { ...FINISHES[1], disabled: true }]} value="standard" onValueChange={noop} />
          </State>
        </Row>
      </Block>

      <Block title="Dimension line" note="Sits under the product preview. Always in millimetres.">
        <div className="max-w-sm"><DimensionLine valueMm={78} label="Width" locale="en-GB" /></div>
      </Block>

      <Block title="Field">
        <Row>
          <Field id="field" state="Default" />
          <Field id="field-focus" state="Focus" className={FOCUS} />
          <Field id="field-disabled" state="Disabled" disabled />
          <Field id="field-error" state="Error" aria-invalid defaultValue="Bartholomew-James" />
        </Row>
      </Block>

      <Block title="Select">
        <Row>
          <State label="Empty">
            <Select value="">
              <SelectTrigger className="w-44" aria-label="Font"><SelectValue placeholder="Choose a font" /></SelectTrigger>
            </Select>
          </State>
          <State label="Chosen">
            <Select value="rounded">
              <SelectTrigger className="w-44" aria-label="Font"><SelectValue>Rounded</SelectValue></SelectTrigger>
            </Select>
          </State>
          <State label="Disabled">
            <Select value="" disabled>
              <SelectTrigger className="w-44" aria-label="Font"><SelectValue placeholder="Choose a font" /></SelectTrigger>
            </Select>
          </State>
        </Row>
      </Block>

      <Block title="Quantity">
        <Row>
          <State label="At the minimum"><QuantitySelector value={1} min={1} step={1} onChange={noop} locale="en-GB" /></State>
          <State label="Above the minimum"><QuantitySelector value={25} min={1} step={1} onChange={noop} locale="en-GB" /></State>
        </Row>
      </Block>

      <Block title="Badge" note="Coral is kept for the main action, so MakeCub does not use the default (coral) badge.">
        <Row>
          {BADGES.map(([variant, label]) => (
            <State key={variant} label={variant}><Badge variant={variant}>{label}</Badge></State>
          ))}
        </Row>
      </Block>

      <Block title="Price" note="Prices are [SAMPLE].">
        <Row>
          <State label="Default"><Price amount={6.99} {...GBP} /></State>
          <State label="Reduced"><Price amount={6.99} compareAtAmount={8.99} {...GBP} /></State>
          <State label="With bulk price"><Price amount={6.99} wholesaleAmount={4.99} {...GBP} /></State>
        </Row>
      </Block>

      <Block title="Product card" note="Without a photo it shows a neutral placeholder. Titles stop after two lines.">
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {(
            [
              ["Default", "[SAMPLE] Name keyring", "", false],
              ["Focus", "[SAMPLE] Name keyring", FOCUS, false],
              ["Long title", "[SAMPLE] Personalised gymnastics trophy with club name, category and date", "", false],
              ["Sold out", "[SAMPLE] Name keyring", "", true],
            ] as const
          ).map(([state, title, className, soldOut]) => (
            <State key={state} label={state}>
              <ProductCard
                href="#components"
                title={title}
                imageAlt=""
                subtitle="From 60 mm"
                price={6.99}
                wholesaleFromAmount={4.99}
                wholesaleFromQuantity={25}
                soldOut={soldOut}
                className={`w-full ${className}`}
                {...GBP}
              />
            </State>
          ))}
        </div>
      </Block>

      <Block title="Alert">
        <div className="grid gap-3 sm:grid-cols-3">
          <Alert>
            <InfoIcon aria-hidden />
            <AlertTitle>Check your design</AlertTitle>
            <AlertDescription>We make exactly what you approve.</AlertDescription>
          </Alert>
          <Alert variant="success">
            <CircleCheckIcon aria-hidden />
            <AlertTitle>Order received</AlertTitle>
            <AlertDescription>[SAMPLE] We have emailed you the details.</AlertDescription>
          </Alert>
          <Alert variant="destructive">
            <OctagonXIcon aria-hidden />
            <AlertTitle>Payment not approved</AlertTitle>
            <AlertDescription>Check your details or choose another way to pay.</AlertDescription>
          </Alert>
        </div>
      </Block>

      <Block title="Toast" note="Static view: in the shop it appears and fades by itself.">
        <div className="flex flex-col gap-3">
          {TOASTS.map(([Icon, color, message]) => (
            <div key={message} className="flex w-full max-w-sm items-center gap-3 rounded-md border border-border bg-popover p-4 text-sm text-popover-foreground shadow-md">
              <Icon className={`size-4 shrink-0 ${color}`} aria-hidden />
              {message}
            </div>
          ))}
        </div>
      </Block>

      <Block title="Loading skeleton">
        <div className="flex w-48 flex-col gap-2">
          <Skeleton className="aspect-square w-full" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-2/3" />
        </div>
      </Block>

      <Block title="Header and footer" note="Suggested composition. The shop does not exist yet.">
        <div className="rounded-lg border border-border"><Header /></div>
        <Footer />
      </Block>
    </Section>
  )
}
