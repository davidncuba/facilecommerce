# MakeCub brand manual

Full version, with every component: [`manual.html`](./manual.html) (opens offline).
To rebuild it: `pnpm --filter @facilecommerce/ui build:manual`.

Values come from `packages/ui/tokens/makecub.json`. After changing one, run
`build:themes`, `build:brand` and `build:manual`.

## Positioning

Personalised products, designed by the customer and made to order, plus
ready-made designs. For people buying gifts, small businesses, clubs and events.

Slogan: *"You design it. We make it."*

This identity is for online use. There are no CMYK, Pantone or print files yet.

## Logo

A cube whose front forms the letter M, with a loose lid. Files are in [`logo/`](./logo).

| Version | File | Use |
| --- | --- | --- |
| Horizontal with slogan | `makecub-horizontal-slogan.svg` | Primary |
| Horizontal | `makecub-horizontal.svg` | Header and shallow spaces |
| Horizontal, reversed | `makecub-horizontal-reversed.svg` | Navy backgrounds |
| Icon | `makecub-icon.svg` | Favicon, avatar |
| Icon, reversed | `makecub-icon-reversed.svg` | App icon, on navy |
| One colour, dark | `makecub-mono-dark.svg` | Single colour on light |
| One colour, white | `makecub-mono-white.svg` | Single colour on dark |

- **Clear space:** half the height of the symbol on all four sides.
- **Minimum size:** icon 16px; horizontal 100px wide; with slogan 200px wide.
- **Do not** stretch, recolour, rotate, or place on a low-contrast background.

Favicon, app icons and the sharing image are in [`app/`](./app), ready to copy
into the shop.

## Colours

| Colour | Hex | Role |
| --- | --- | --- |
| Navy | `#252B45` | Text, logo, selected options |
| Lilac | `#B8CBFF` | Supporting colour, reversed logo |
| Coral | `#FF9B80` | Main action, logo lid |
| Light | `#F7F8FC` | Page background |
| Soft lilac | `#E6EDFF` | Product stage, highlights |
| Dark lilac | `#4357B4` | Links and focus |

- Text on coral is always navy. Text on lilac is navy or dark lilac. Never white.
- Coral is only for the main action and the logo. One coral button per view.
- Contrast is WCAG AA: 4.5:1 for text, 3:1 for large text and essential graphics.

## Typography and shape

Headings, buttons and prices in **Outfit**; body text in **Figtree**. Both are
free Google Fonts. Prices use tabular figures. The base radius is 10px, with
fine borders and one soft shadow. Icons are Lucide, 2px stroke.

## Bulk pricing

Bulk prices apply to identical items. Different names or designs are counted
separately: 25 keyrings with 25 different names pay the single-item price.

## Photography

Real printed pieces on a neutral light background, square in listings, with a
texture close-up and something that shows the size. Example products and images
are labelled `[SAMPLE]`.

## Tone of voice

Friendly, direct and confident, in British English. Sell the result, not the
technology. No false urgency, invented reviews or untested claims. Use "Made to
order in Great Britain" only when it is true.
