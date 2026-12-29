import { ContrastTable, Scales, TokenTable, type SemanticName } from "../shared/colour-tables"
import { Block, logo, logoSize, Rules, Section, tokens } from "./shared"

const { semantic, scales } = tokens.colors

const VERSIONS = [
  ["horizontal-slogan", "Horizontal with slogan (primary)", "bg-card"],
  ["horizontal", "Horizontal (header and shallow spaces)", "bg-card"],
  ["horizontal-reversed", "Reversed (navy backgrounds only)", "bg-neutral-900"],
  ["icon", "Icon (favicon, avatar)", "bg-card"],
  ["icon-reversed", "Reversed icon (app icon, on navy)", "bg-neutral-900"],
  ["mono-dark", "One colour, dark", "bg-card"],
  ["mono-white", "One colour, white (dark backgrounds only)", "bg-neutral-900"],
] as const

const MISUSE = [
  ["Do not stretch", { transform: "scaleY(1.7)" }, false],
  ["Do not change the colours", { filter: "hue-rotate(140deg)" }, false],
  ["Do not rotate", { transform: "rotate(-12deg)" }, false],
  ["Do not place on a busy or low-contrast background", undefined, true],
] as const

const { width, height } = logoSize("horizontal")
const CLEAR = `${((height / 2 / (width + height)) * 100).toFixed(2)}%`

export function Logo() {
  return (
    <Section
      id="logo"
      title="Logo"
      lead="A cube whose front forms the letter M, with a loose lid on top. The full stop in the wordmark is a small cube."
    >
      <Block title="Versions">
        <div className="grid gap-4 sm:grid-cols-2">
          {VERSIONS.map(([name, label, bg]) => (
            <figure key={name} className="flex min-w-0 flex-col gap-2">
              <div className={`flex h-40 items-center justify-center rounded-lg border border-border p-6 ${bg}`}>
                <img
                  src={logo(name)}
                  alt={`MakeCub logo: ${label}`}
                  className={name.startsWith("icon") ? "size-24" : "w-full max-w-72"}
                />
              </div>
              <figcaption className="text-sm text-muted-foreground">
                {label}<br /><code>makecub-{name}.svg</code>
              </figcaption>
            </figure>
          ))}
        </div>
        <p className="text-sm text-muted-foreground">
          The wordmark is set in Outfit Bold and the slogan in Figtree Medium,
          both converted to outlines.
        </p>
      </Block>

      <Block title="Clear space" note="Keep a margin of half the height of the symbol on all four sides.">
        <div className="w-full max-w-xl">
          <div className="border border-dashed border-ring bg-lilac-100" style={{ padding: CLEAR }}>
            <img
              src={logo("horizontal")}
              alt="MakeCub logo with its clear space"
              className="block w-full bg-card outline-1 outline-ring outline-dashed"
            />
          </div>
        </div>
      </Block>

      <Block title="Minimum size">
        <div className="flex flex-wrap items-end gap-10">
          <figure className="flex flex-col items-start gap-2">
            <img src={logo("icon")} alt="Icon at 16px" width={16} height={16} />
            <figcaption className="text-sm text-muted-foreground">Icon: 16px</figcaption>
          </figure>
          <figure className="flex flex-col items-start gap-2">
            <img src={logo("horizontal")} alt="Horizontal logo at 100px" width={100} />
            <figcaption className="text-sm text-muted-foreground">Horizontal: 100px wide</figcaption>
          </figure>
          <figure className="flex flex-col items-start gap-2">
            <img src={logo("horizontal-slogan")} alt="Logo with slogan at 200px" width={200} />
            <figcaption className="text-sm text-muted-foreground">With slogan: 200px wide</figcaption>
          </figure>
        </div>
      </Block>

      <Block title="Do not">
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {MISUSE.map(([label, style, busy]) => (
            <figure key={label} className="flex min-w-0 flex-col gap-2">
              <div
                className="flex h-32 items-center justify-center overflow-hidden rounded-lg border border-destructive bg-card p-3"
                style={
                  busy
                    ? { background: `linear-gradient(135deg, ${scales.neutral["700"]}, ${scales.coral["500"]}, ${scales.lilac["600"]})` }
                    : undefined
                }
              >
                <img src={logo("horizontal")} alt="" className="w-4/5" style={style} />
              </div>
              <figcaption className="text-sm font-medium text-destructive">{label}</figcaption>
            </figure>
          ))}
        </div>
      </Block>
    </Section>
  )
}

const ROLES: Record<SemanticName, string> = {
  background: "Page background",
  foreground: "Main text and selected options",
  card: "Cards and panels",
  "card-foreground": "Text on cards",
  popover: "Lists and toasts",
  "popover-foreground": "Text on lists and toasts",
  primary: "Main action",
  "primary-foreground": "Text on the main action",
  secondary: "Product stage and secondary button",
  "secondary-foreground": "Text on secondary surfaces",
  muted: "Quiet surface",
  "muted-foreground": "Supporting text",
  accent: "Hover highlight",
  "accent-foreground": "Text on the highlight",
  destructive: "Errors and destructive actions",
  "destructive-foreground": "Text on errors",
  border: "Borders and dividers",
  input: "Field and swatch borders",
  ring: "Links, information and focus",
  success: "Success",
  "success-foreground": "Text on success",
  warning: "Warning",
  "warning-foreground": "Text on warning",
  wholesale: "Bulk pricing labels and messages",
  "wholesale-foreground": "Text on bulk pricing",
  "wholesale-muted": "Soft bulk pricing background",
}

export function Colours() {
  return (
    <Section
      id="colours"
      title="Colours"
      lead="Navy for text, lilac for surfaces, coral for the one action that matters. Light theme only."
    >
      <Rules
        items={[
          "Coral is only for the main action and the logo. One coral button per view.",
          "Text on coral is always navy. Text on lilac is navy or dark lilac. Never white.",
          "Links and focus use the dark lilac (ring), not coral.",
          "Errors use the dark red with an icon or a message, never colour alone.",
          "Product colours are product data. They are not part of this palette.",
        ]}
      />
      <Block title="Scales" note="The four brand colours are neutral 50, neutral 900, lilac 300 and coral 400.">
        <Scales scales={scales} names={{ lilac: "Lilac", coral: "Coral", neutral: "Neutral (navy family)" }} />
      </Block>
      <Block title="Semantic tokens" note="What the code uses. Each token is a CSS variable in the theme.">
        <TokenTable head={["Colour", "Token", "Hex", "Role"]} semantic={semantic} roles={ROLES} />
      </Block>
    </Section>
  )
}

export function Contrast() {
  return (
    <Section
      id="contrast"
      title="Contrast"
      lead="WCAG AA as a minimum: 4.5:1 for text, 3:1 for large text and essential graphics. Ratios are calculated from the tokens."
    >
      <ContrastTable
        head={["Sample", "Foreground / background", "Use", "Ratio", "Minimum", "Result"]}
        tokens={tokens}
        kinds={{ text: "Text", large: "Large text", graphic: "Graphic" }}
        results={["Pass", "Fail"]}
        decimal="."
      />
    </Section>
  )
}
