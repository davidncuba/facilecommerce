import { Price } from "@facilecommerce/ui/components/price"
import { WholesaleProgress } from "@facilecommerce/ui/components/wholesale-progress"
import { WholesaleTierTable } from "@facilecommerce/ui/components/wholesale-tier-table"
import { Block, GBP, Rules, Section, State, Table } from "./shared"

const TIERS = [
  { minQuantity: 1, maxQuantity: 9, unitAmount: 6.99 },
  { minQuantity: 10, maxQuantity: 24, unitAmount: 5.99 },
  { minQuantity: 25, maxQuantity: null, unitAmount: 4.99 },
]

export function BulkPricing() {
  return (
    <Section id="bulk-pricing" title="Bulk pricing" lead="How quantity discounts are explained. Tiers and prices below are [SAMPLE].">
      <Rules
        items={[
          "Bulk prices apply to identical items. Different names or designs are counted separately.",
          "Example: 25 keyrings with 25 different names pay the single-item price. 25 keyrings with the same design pay the 25+ price.",
          "Say this next to the price table and again in the basket.",
        ]}
      />
      <Block title="Price table">
        <div className="grid gap-4 sm:grid-cols-2">
          <State label="No quantity chosen"><WholesaleTierTable tiers={TIERS} {...GBP} /></State>
          <State label="Active tier (12 identical items)"><WholesaleTierTable tiers={TIERS} activeQuantity={12} {...GBP} /></State>
        </div>
      </Block>
      <Block title="Progress message">
        <div className="flex flex-col items-start gap-4">
          <State label="4 identical items"><WholesaleProgress tiers={TIERS} quantity={4} {...GBP} /></State>
          <State label="One to go"><WholesaleProgress tiers={TIERS} quantity={9} {...GBP} /></State>
          <State label="Best tier"><WholesaleProgress tiers={TIERS} quantity={25} {...GBP} /></State>
          <State label="Price with bulk price"><Price amount={6.99} wholesaleAmount={4.99} {...GBP} /></State>
        </div>
      </Block>
    </Section>
  )
}

const SHOTS = ["Finished piece", "Texture close-up", "In the hand, for scale"]

export function Photography() {
  return (
    <Section id="photography" title="Photography" lead="There are no real photos yet. The frames below are placeholders.">
      <Rules
        items={[
          "Photograph the real printed piece, never a render presented as a photo.",
          "Neutral light background, soft daylight, square (1:1) in listings.",
          "Every product has the finished piece, a close-up of the texture and something that shows its size.",
          "Show the gift, the desk or the podium. Leave printers and filament out of the shop.",
          "Label example products and images [SAMPLE]. No third-party images, logos or characters without permission.",
        ]}
      />
      <div className="grid max-w-2xl grid-cols-3 gap-4">
        {SHOTS.map((label) => (
          <div key={label} className="flex aspect-square items-center justify-center rounded-lg border border-border bg-secondary p-3 text-center text-sm">
            [SAMPLE] {label}
          </div>
        ))}
      </div>
    </Section>
  )
}

const VOICE = [
  ["Button", "Start designing", "SHOP NOW!!!"],
  ["Error", "That name is too long for this keyring. Try 10 characters or fewer.", "Error 422: invalid input."],
  ["Empty state", "Your basket is empty. Start with a name keyring.", "Nothing here."],
  ["Bulk price", "Add 4 more items for the bulk price.", "Today only! Hurry!"],
  ["Product", "A keyring with your name, in the colours you choose.", "FDM-printed PLA tag, 0.2 mm layers."],
] as const

export function ToneOfVoice() {
  return (
    <Section id="tone-of-voice" title="Tone of voice" lead="Friendly, direct and confident, in British English. We sell the result, not the technology.">
      <Table head={["Where", "Write", "Avoid"]}>
        {VOICE.map(([where, yes, no]) => (
          <tr key={where}>
            <td className="font-medium">{where}</td>
            <td>{yes}</td>
            <td className="text-muted-foreground">{no}</td>
          </tr>
        ))}
      </Table>
      <Block title="Never">
        <Rules
          items={[
            "False urgency, or invented reviews and offers.",
            '"Made to order in Great Britain" unless it is true for that product.',
            "Claims about strength, heat, food contact or child safety that have not been tested.",
          ]}
        />
      </Block>
    </Section>
  )
}
