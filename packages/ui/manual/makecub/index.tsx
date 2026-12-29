import { Colours, Contrast, Logo } from "./brand"
import { Components } from "./components"
import { Example } from "./example"
import { Icons, Spacing, Typography } from "./foundations"
import { BulkPricing, Photography, ToneOfVoice } from "./guides"
import { logo, SLOGAN } from "./shared"

const NAV = [
  ["logo", "Logo"],
  ["colours", "Colours"],
  ["contrast", "Contrast"],
  ["typography", "Typography"],
  ["spacing", "Spacing"],
  ["icons", "Icons"],
  ["components", "Components"],
  ["bulk-pricing", "Bulk pricing"],
  ["photography", "Photography"],
  ["tone-of-voice", "Tone of voice"],
  ["example", "Example"],
] as const

export function Manual() {
  return (
    <div className="mx-auto w-full max-w-5xl px-4 sm:px-6">
      <header className="flex flex-col gap-4 border-b border-border py-10">
        <img src={logo("horizontal-slogan")} alt={`MakeCub. ${SLOGAN}`} className="w-full max-w-sm" />
        <h1 className="text-4xl font-bold">Brand manual</h1>
        <p className="max-w-2xl text-muted-foreground">
          Personalised products, designed by the customer and made to order,
          plus ready-made designs. For people buying gifts, small businesses,
          clubs and events. For use online.
        </p>
        <nav aria-label="Sections">
          <ul className="flex flex-wrap gap-x-4 gap-y-2 text-sm font-medium">
            {NAV.map(([id, label]) => (
              <li key={id}>
                <a href={`#${id}`} className="text-ring underline-offset-4 hover:underline">{label}</a>
              </li>
            ))}
          </ul>
        </nav>
      </header>
      <main>
        <Logo />
        <Colours />
        <Contrast />
        <Typography />
        <Spacing />
        <Icons />
        <Components />
        <BulkPricing />
        <Photography />
        <ToneOfVoice />
        <Example />
      </main>
    </div>
  )
}
