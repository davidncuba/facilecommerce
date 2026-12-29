import { Alert, AlertDescription, AlertTitle } from "@facilecommerce/ui/components/alert"
import { Badge } from "@facilecommerce/ui/components/badge"
import { Button } from "@facilecommerce/ui/components/button"
import { Input } from "@facilecommerce/ui/components/input"
import { Label } from "@facilecommerce/ui/components/label"
import { Price } from "@facilecommerce/ui/components/price"
import { ProductCard } from "@facilecommerce/ui/components/product-card"
import { QuantitySelector } from "@facilecommerce/ui/components/quantity-selector"
import { Select, SelectTrigger, SelectValue } from "@facilecommerce/ui/components/select"
import { Skeleton } from "@facilecommerce/ui/components/skeleton"
import {
  CircleCheckIcon,
  InfoIcon,
  OctagonXIcon,
  ShoppingCart,
  TriangleAlertIcon,
} from "lucide-react"
import { Footer, Header } from "./loja"
import { Block, FOCUS, Row, Section, State } from "./shared"

const noop = () => {}

const BUTTONS = [
  ["default", "Principal", "Comprar", "brightness-90"],
  ["secondary", "Secundário", "Ver detalhes", "brightness-95"],
  ["outline", "Contorno", "Continuar comprando", "bg-accent text-accent-foreground"],
  ["ghost", "Fantasma", "Limpar filtros", "bg-accent text-accent-foreground"],
  ["link", "Texto", "Ver políticas", "underline"],
  ["destructive", "Destrutivo", "Remover item", "brightness-90"],
] as const

const BADGES = [
  ["default", "Novo [FICTÍCIO]"],
  ["secondary", "19 x 15 x 6"],
  ["outline", "Com visor"],
  ["wholesale", "Atacado"],
  ["success", "Pago"],
  ["warning", "Aguardando pagamento"],
  ["destructive", "Esgotado"],
] as const

const TOASTS = [
  [CircleCheckIcon, "text-success", "Caixas adicionadas ao carrinho"],
  [InfoIcon, "text-ring", "O atacado conta por modelo"],
  [TriangleAlertIcon, "text-warning", "Restam poucas unidades [FICTÍCIO]"],
  [OctagonXIcon, "text-destructive", "Não foi possível adicionar. Tente de novo."],
] as const

function Field({
  id,
  state,
  ...props
}: React.ComponentProps<typeof Input> & { state: string }) {
  const error = props["aria-invalid"]

  return (
    <div className="flex w-56 flex-col gap-2">
      <Label htmlFor={id}>CEP</Label>
      <Input id={id} placeholder="00000-000" aria-describedby={error ? `${id}-erro` : undefined} {...props} />
      {error && (
        <p id={`${id}-erro`} className="text-sm text-destructive">
          Confira o CEP: são 8 números.
        </p>
      )}
      <span className="text-xs text-muted-foreground">{state}</span>
    </div>
  )
}

function SelectState({
  state,
  className,
  disabled,
  invalid,
  placeholder,
}: {
  state: string
  className?: string
  disabled?: boolean
  invalid?: boolean
  placeholder?: boolean
}) {
  return (
    <State label={state}>
      <Select value={placeholder ? "" : "branca"} disabled={disabled}>
        <SelectTrigger className={`w-44 ${className ?? ""}`} aria-label="Cor" aria-invalid={invalid}>
          <SelectValue placeholder="Escolha a cor">{placeholder ? undefined : "Branca"}</SelectValue>
        </SelectTrigger>
      </Select>
    </State>
  )
}

export function Componentes() {
  return (
    <Section
      id="componentes"
      title="Componentes"
      lead="Os mesmos componentes do pacote @facilecommerce/ui usados pela loja. Hover e foco aparecem fixos, para consulta."
    >
      <Block title="Botão" note="Não usar o estilo de texto (link) sobre superfícies secondary ou accent.">
        {BUTTONS.map(([variant, name, label, hover]) => (
          <Row key={variant}>
            <span className="w-24 self-center text-sm font-medium">{name}</span>
            <State label="Normal"><Button variant={variant}>{label}</Button></State>
            <State label="Hover"><Button variant={variant} className={hover}>{label}</Button></State>
            <State label="Foco"><Button variant={variant} className={FOCUS}>{label}</Button></State>
            <State label="Desabilitado"><Button variant={variant} disabled>{label}</Button></State>
            <State label="Erro"><Button variant={variant} aria-invalid>{label}</Button></State>
          </Row>
        ))}
        <Row>
          <State label="Pequeno"><Button size="sm">Comprar</Button></State>
          <State label="Padrão"><Button>Comprar</Button></State>
          <State label="Grande"><Button size="lg">Adicionar ao carrinho</Button></State>
          <State label="Ícone">
            <Button size="icon" variant="outline" aria-label="Carrinho"><ShoppingCart aria-hidden /></Button>
          </State>
        </Row>
      </Block>

      <Block title="Campo">
        <Row>
          <Field id="campo" state="Normal" />
          <Field id="campo-foco" state="Foco" className={FOCUS} />
          <Field id="campo-off" state="Desabilitado" disabled />
          <Field id="campo-erro" state="Erro" aria-invalid defaultValue="1234" />
        </Row>
      </Block>

      <Block title="Select">
        <Row>
          <SelectState state="Sem escolha" placeholder />
          <SelectState state="Preenchido" />
          <SelectState state="Hover (igual ao normal)" />
          <SelectState state="Foco" className={FOCUS} />
          <SelectState state="Desabilitado" disabled />
          <SelectState state="Erro" invalid />
          <State label="Lista aberta (representação estática)">
            <div className="w-44 rounded-md border border-border bg-popover p-1 text-sm text-popover-foreground shadow-md">
              <div className="rounded-sm bg-accent px-2 py-1.5 text-accent-foreground">Branca</div>
              <div className="px-2 py-1.5">Kraft</div>
              <div className="px-2 py-1.5 opacity-50">Preta (indisponível)</div>
            </div>
          </State>
        </Row>
      </Block>

      <Block title="Seletor de quantidade" note="Respeita mínimo e múltiplo: valor digitado fora da regra sobe para o próximo válido. Hover e foco dos botões seguem o botão de contorno.">
        <Row>
          <State label="No mínimo (diminuir desabilitado)">
            <QuantitySelector value={10} min={10} step={5} onChange={noop} />
          </State>
          <State label="Acima do mínimo">
            <QuantitySelector value={25} min={10} step={5} onChange={noop} />
          </State>
          <State label="Foco no campo">
            <QuantitySelector value={25} min={10} step={5} onChange={noop} className="[&_input]:ring-2 [&_input]:ring-ring [&_input]:ring-offset-2" />
          </State>
        </Row>
      </Block>

      <Block title="Selo">
        <Row>
          {BADGES.map(([variant, label]) => (
            <State key={variant} label={variant}><Badge variant={variant}>{label}</Badge></State>
          ))}
          <State label="Foco (selo clicável)">
            <Badge asChild variant="outline" className={FOCUS}><a href="#componentes">Com visor</a></Badge>
          </State>
        </Row>
      </Block>

      <Block title="Preço" note="O preço é por caixa. O de atacado só aparece quando é menor que o normal. Exemplos [FICTÍCIO].">
        <Row>
          <State label="Normal"><Price amount={4.9} currencyCode="brl" locale="pt-BR" /></State>
          <State label="Riscado"><Price amount={4.9} compareAtAmount={5.9} currencyCode="brl" locale="pt-BR" /></State>
          <State label="Com atacado"><Price amount={4.9} wholesaleAmount={3.9} currencyCode="brl" locale="pt-BR" /></State>
        </Row>
      </Block>

      <Block title="Card de produto" note="Sem imagem, mostra um placeholder neutro. O nome é cortado em 2 linhas.">
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {(
            [
              ["Normal", "[FICTÍCIO] Caixa com visor", ""],
              ["Hover", "[FICTÍCIO] Caixa com visor", "[&_h3]:underline"],
              ["Foco", "[FICTÍCIO] Caixa com visor", FOCUS],
              ["Nome longo", "[FICTÍCIO] Caixa para doces finos com visor transparente, divisórias e tampa reforçada", ""],
            ] as const
          ).map(([state, title, className]) => (
            <State key={state} label={state}>
              <ProductCard
                href="#componentes"
                title={title}
                imageAlt=""
                subtitle="19 x 15 x 6 cm"
                price={4.9}
                wholesaleFromAmount={3.9}
                wholesaleFromQuantity={10}
                className={`w-full ${className}`}
              />
            </State>
          ))}
        </div>
      </Block>

      <Block title="Alerta">
        <div className="grid gap-3 sm:grid-cols-3">
          <Alert>
            <InfoIcon aria-hidden />
            <AlertTitle>Informação</AlertTitle>
            <AlertDescription>O atacado conta por modelo.</AlertDescription>
          </Alert>
          <Alert variant="success">
            <CircleCheckIcon aria-hidden />
            <AlertTitle>Pedido recebido</AlertTitle>
            <AlertDescription>[FICTÍCIO] Enviamos os detalhes por e-mail.</AlertDescription>
          </Alert>
          <Alert variant="destructive">
            <OctagonXIcon aria-hidden />
            <AlertTitle>Pagamento não aprovado</AlertTitle>
            <AlertDescription>Confira os dados ou escolha outra forma de pagamento.</AlertDescription>
          </Alert>
        </div>
      </Block>

      <Block title="Toast" note="Representação estática: na loja o aviso aparece e some sozinho.">
        <div className="flex flex-col gap-3">
          {TOASTS.map(([Icon, color, message]) => (
            <div key={message} className="flex w-full max-w-sm items-center gap-3 rounded-md border border-border bg-popover p-4 text-sm text-popover-foreground shadow-md">
              <Icon className={`size-4 shrink-0 ${color}`} aria-hidden />
              {message}
            </div>
          ))}
        </div>
      </Block>

      <Block title="Esqueleto de carregamento">
        <div className="flex w-48 flex-col gap-2">
          <Skeleton className="aspect-square w-full" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-2/3" />
        </div>
      </Block>

      <Block title="Cabeçalho" note="Réplica estática do cabeçalho da loja. No celular o menu vira gaveta.">
        <Header />
      </Block>

      <Block title="Rodapé" note="Réplica estática. Os dados de contato ainda não existem.">
        <Footer />
      </Block>
    </Section>
  )
}
