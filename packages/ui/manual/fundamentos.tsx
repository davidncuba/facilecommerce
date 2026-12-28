import { Check, Package, Search, ShoppingCart, Truck, UserRound } from "lucide-react"
import { Block, Section, Table, tokens } from "./shared"

const TYPE = [
  ["Título", "Archivo", "text-4xl font-heading font-extrabold", "36 / 40px", "800", "Caixas com visor"],
  ["Subtítulo", "Archivo", "text-xl font-heading font-bold", "20 / 28px", "700", "Escolha o tamanho"],
  ["Corpo", "Inter", "text-base", "16 / 24px", "400", "Caixa montada, com visor transparente."],
  ["Legenda", "Inter", "text-xs text-muted-foreground", "12 / 16px", "400", "19 x 15 x 6 cm"],
  ["Preço", "Archivo", "text-lg font-heading font-bold tabular-nums", "18 / 28px", "700", "R$ 4,90"],
  ["Preço de atacado", "Archivo", "text-sm font-heading font-bold text-wholesale tabular-nums", "14 / 20px", "700", "Atacado: R$ 3,90"],
] as const

export function Tipografia() {
  return (
    <Section
      id="tipografia"
      title="Tipografia"
      lead={`Títulos, botões e preços em ${tokens.fonts.heading}. Corpo em ${tokens.fonts.body}. Preços sempre com números tabulares.`}
    >
      <Table head={["Estilo", "Amostra", "Fonte", "Tamanho / linha", "Peso"]}>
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
  ["sm", base - 2, "rounded-sm", "Selos"],
  ["md", base, "rounded-md", "Botões e campos"],
  ["lg", base + 2, "rounded-lg", "Cards e alertas"],
  ["xl", base + 6, "rounded-xl", "Painéis grandes"],
] as const

const BREAKPOINTS = [
  ["(base)", "0px", "Celular: o foco do design"],
  ["sm", "640px", "Celular deitado"],
  ["md", "768px", "Tablet"],
  ["lg", "1024px", "Menu completo no cabeçalho"],
  ["xl", "1280px", "Desktop"],
  ["2xl", "1536px", "Telas grandes"],
] as const

export function Espacamento() {
  return (
    <Section
      id="espacamento"
      title="Espaçamento e forma"
      lead="Base de 4px. Cantos retos discretos, bordas finas no lugar de sombras pesadas."
    >
      <Block title="Espaços">
        <ul className="flex flex-col gap-2">
          {SPACES.map(([step, width]) => (
            <li key={step} className="flex items-center gap-3 text-sm">
              <span className="w-20 tabular-nums">
                {step} = {step * 4}px
              </span>
              <span className={`h-3 ${width} bg-primary`} />
            </li>
          ))}
        </ul>
      </Block>

      <Block title="Raios">
        <div className="flex flex-wrap gap-6">
          {RADII.map(([name, px, className, use]) => (
            <figure key={name} className="flex flex-col gap-2">
              <div className={`size-20 border border-input bg-muted ${className}`} />
              <figcaption className="text-xs text-muted-foreground">
                {name}: {px}px
                <br />
                {use}
              </figcaption>
            </figure>
          ))}
        </div>
      </Block>

      <Block title="Sombras">
        <div className="flex flex-wrap gap-6">
          {(["sm", "md"] as const).map((name) => (
            <figure key={name} className="flex flex-col gap-2">
              <div
                className={`h-20 w-40 rounded-lg border border-border bg-card ${name === "sm" ? "shadow-sm" : "shadow-md"}`}
              />
              <figcaption className="text-xs text-muted-foreground">
                {name}: <code>{tokens.shadows[name]}</code>
              </figcaption>
            </figure>
          ))}
        </div>
      </Block>

      <Block title="Larguras e breakpoints" note="Conteúdo da loja: largura máxima de 1440px, margem lateral de 16px no celular e 24px a partir de 640px.">
        <Table head={["Breakpoint", "A partir de", "Referência"]}>
          {BREAKPOINTS.map(([name, width, use]) => (
            <tr key={name}>
              <td><code>{name}</code></td>
              <td className="tabular-nums">{width}</td>
              <td>{use}</td>
            </tr>
          ))}
        </Table>
      </Block>
    </Section>
  )
}

const ICONS = [ShoppingCart, Search, UserRound, Package, Truck, Check]
const SIZES = [
  [16, "size-4", "Dentro de botões e selos"],
  [20, "size-5", "Cabeçalho"],
  [24, "size-6", "Destaques e estados vazios"],
] as const

export function Icones() {
  return (
    <Section id="icones" title="Ícones" lead="Lucide, traço de 2px, nos tamanhos 16, 20 e 24.">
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
