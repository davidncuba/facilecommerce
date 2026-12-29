import { contrastRatio } from "@facilecommerce/ui/lib/contrast"
import { Badge } from "@facilecommerce/ui/components/badge"
import { Block, logo, Section, SLOGAN, Table, tokens } from "./shared"

const { semantic, scales } = tokens.colors
const comma = (value: number) => value.toFixed(2).replace(".", ",")

const VERSIONS = [
  ["horizontal-slogan", "Horizontal com slogan (principal)", "bg-background"],
  ["horizontal", "Horizontal sem slogan (cabeçalho, espaços baixos)", "bg-background"],
  ["icone", "Ícone (favicon, avatar, ícone de app)", "bg-background"],
  ["mono-escuro", "Monocromática escura", "bg-muted"],
  ["mono-branco", "Monocromática branca (só sobre fundo escuro)", "bg-neutral-900"],
] as const

const MISUSE = [
  ["Não distorcer", "w-4/5", "bg-background", { transform: "scaleY(2)" }],
  ["Não trocar as cores", "w-4/5", "bg-background", { filter: "hue-rotate(140deg)" }],
  ["Não girar", "w-4/5", "bg-background", { transform: "rotate(-12deg)" }],
  [
    "Não aplicar sobre foto sem contraste",
    "w-4/5",
    "",
    undefined,
  ],
] as const

/* Geometria do SVG horizontal: viewBox de 1965 de largura, "Y" com 232. */
const LOGO_WIDTH = 1965
const Y_HEIGHT = 232
const CLEAR = `${((Y_HEIGHT / (LOGO_WIDTH + 2 * Y_HEIGHT)) * 100).toFixed(2)}%`

export function Logo() {
  return (
    <Section
      id="logo"
      title="Logo"
      lead="Redesenho vetorial fiel ao logo original: caixa, C e check, com o letreiro em contorno e fundo transparente."
    >
      <Block title="Versões">
        <div className="grid gap-4 sm:grid-cols-2">
          {VERSIONS.map(([name, label, bg]) => (
            <figure key={name} className="flex min-w-0 flex-col gap-2">
              <div className={`flex h-40 items-center justify-center rounded-lg border border-border p-6 ${bg}`}>
                <img
                  src={logo(name)}
                  alt={`Logo Yespack: ${label}`}
                  className={name === "icone" ? "h-24 w-24" : "w-full max-w-72"}
                />
              </div>
              <figcaption className="text-sm text-muted-foreground">
                {label} · <code>yespack-{name}.svg</code>
              </figcaption>
            </figure>
          ))}
        </div>
        <p className="text-sm text-muted-foreground">
          Letreiro em Archivo (peso 900, largura 85) e slogan em Inter 500, ambos
          convertidos em contorno. A fonte do slogan difere um pouco da do
          arquivo original em imagem.
        </p>
      </Block>

      <Block
        title="Área de proteção"
        note={'Em volta do logo fica livre um espaço igual à altura do "Y", nos quatro lados.'}
      >
        <div className="w-full max-w-xl">
          {/* o padding em % mede o bloco que contém: este wrapper */}
          <div
            className="border border-dashed border-ring bg-blue-50"
            style={{ padding: CLEAR }}
          >
            <img
              src={logo("horizontal")}
              alt="Logo Yespack com área de proteção"
              className="block w-full border border-dashed border-ring bg-background"
            />
          </div>
        </div>
      </Block>

      <Block title="Tamanho mínimo">
        <div className="flex flex-wrap items-end gap-10">
          <figure className="flex flex-col items-start gap-2">
            <img src={logo("icone")} alt="Ícone em 24px" width={24} height={24} />
            <figcaption className="text-sm text-muted-foreground">Ícone: 24px</figcaption>
          </figure>
          <figure className="flex flex-col items-start gap-2">
            <img src={logo("horizontal")} alt="Logo horizontal em 120px" width={120} />
            <figcaption className="text-sm text-muted-foreground">
              Horizontal: 120px de largura
            </figcaption>
          </figure>
        </div>
      </Block>

      <Block title="Usos proibidos">
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {MISUSE.map(([label, size, bg, style]) => (
            <figure key={label} className="flex min-w-0 flex-col gap-2">
              <div
                className={`flex h-32 items-center justify-center overflow-hidden rounded-lg border border-destructive p-3 ${bg}`}
                style={
                  bg
                    ? undefined
                    : { background: `linear-gradient(135deg, ${scales.green["600"]}, ${scales.neutral["500"]}, ${scales.blue["500"]})` }
                }
              >
                <img src={logo("horizontal")} alt="" className={size} style={style} />
              </div>
              <figcaption className="text-sm font-medium text-destructive">{label}</figcaption>
            </figure>
          ))}
        </div>
      </Block>

      <p className="font-heading text-xl font-bold">{SLOGAN}</p>
    </Section>
  )
}

const ROLES: Record<keyof typeof semantic, string> = {
  background: "Fundo da página",
  foreground: "Texto principal",
  card: "Fundo de card",
  "card-foreground": "Texto em card",
  popover: "Fundo de lista e toast",
  "popover-foreground": "Texto em lista e toast",
  primary: "Ação principal (comprar)",
  "primary-foreground": "Texto sobre a ação principal",
  secondary: "Superfície e botão secundário",
  "secondary-foreground": "Texto sobre o secundário",
  muted: "Superfície cinza-clara",
  "muted-foreground": "Texto de apoio",
  accent: "Realce de hover",
  "accent-foreground": "Texto sobre o realce",
  destructive: "Erro e ação destrutiva",
  "destructive-foreground": "Texto sobre o erro",
  border: "Bordas e divisórias",
  input: "Borda de campos",
  ring: "Azul: links, informação e foco",
  success: "Sucesso",
  "success-foreground": "Texto sobre sucesso",
  warning: "Atenção",
  "warning-foreground": "Texto sobre atenção",
  wholesale: "Atacado: selos, faixas e avisos",
  "wholesale-foreground": "Texto sobre atacado",
  "wholesale-muted": "Fundo suave de atacado",
}

const SCALE_NAMES: Record<string, string> = { green: "Verde", blue: "Azul", neutral: "Neutro (cinza frio)" }

export function Cores() {
  const linkOnSurface = comma(contrastRatio(semantic.ring, semantic.secondary))

  return (
    <Section
      id="cores"
      title="Cores"
      lead="Verde é ação principal e atacado. Azul é link, informação e foco. Cinza-chumbo é texto. Só tema claro."
    >
      <Block
        title="Escalas"
        note="O logo mantém o tom original (500). Componentes usam o tom da escala que der contraste."
      >
        {(Object.keys(scales) as (keyof typeof scales)[]).map((name) => (
          <div key={name} className="flex flex-col gap-2">
            <h4 className="text-sm font-bold">{SCALE_NAMES[name]}</h4>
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
        ))}
      </Block>

      <Block title="Tokens semânticos" note="O que o código usa. Cada token é uma variável CSS do tema.">
        <Table head={["Cor", "Token", "Hex", "Papel"]}>
          {(Object.keys(semantic) as (keyof typeof semantic)[]).map((name) => (
            <tr key={name}>
              <td>
                <div className="size-8 rounded-md border border-border" style={{ backgroundColor: semantic[name] }} />
              </td>
              <td><code>--{name}</code></td>
              <td><code>{semantic[name]}</code></td>
              <td>{ROLES[name]}</td>
            </tr>
          ))}
        </Table>
      </Block>

      <div className="max-w-2xl rounded-lg border border-warning px-4 py-3 text-sm">
        <strong className="text-warning">Atenção:</strong> não colocar texto em
        estilo de link (<code>text-ring</code>) sobre superfícies{" "}
        <code>secondary</code> ou <code>accent</code>. A razão fica em{" "}
        {linkOnSurface}:1, abaixo de 4,50:1.
      </div>
    </Section>
  )
}

const KINDS = {
  text: ["Texto", 4.5],
  large: ["Texto grande", 3],
  graphic: ["Elemento gráfico", 3],
} as const

export function Contraste() {
  return (
    <Section
      id="contraste"
      title="Contraste"
      lead="Mínimo WCAG AA: texto 4,5:1; texto grande (24px ou mais, ou 18,66px em negrito) e elementos gráficos 3:1. Razões calculadas a partir dos tokens."
    >
      <Table head={["Amostra", "Frente / fundo", "Uso", "Razão", "Mínimo", "Resultado"]}>
        {tokens.contrastPairs.map(({ fg, bg, kind }) => {
          const ratio = contrastRatio(semantic[fg], semantic[bg])
          const [label, minimum] = KINDS[kind]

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
              <td>{label}</td>
              <td className="tabular-nums">{comma(ratio)}:1</td>
              <td className="tabular-nums">{comma(minimum)}:1</td>
              <td>
                {ratio >= minimum ? (
                  <Badge variant="success">Passa</Badge>
                ) : (
                  <Badge variant="destructive">Falha</Badge>
                )}
              </td>
            </tr>
          )
        })}
      </Table>
    </Section>
  )
}
