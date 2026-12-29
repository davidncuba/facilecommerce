import { Price } from "@facilecommerce/ui/components/price"
import { WholesaleProgress } from "@facilecommerce/ui/components/wholesale-progress"
import { WholesaleTierTable } from "@facilecommerce/ui/components/wholesale-tier-table"
import { Block, Rules, Section, State, Table } from "./shared"

export const TIERS = [
  { minQuantity: 1, maxQuantity: 9, unitAmount: 4.9 },
  { minQuantity: 10, maxQuantity: 49, unitAmount: 3.9 },
  { minQuantity: 50, maxQuantity: null, unitAmount: 2.9 },
]

export function Atacado() {
  return (
    <Section id="atacado" title="Atacado" lead="Como o preço de atacado é explicado na loja. Faixas e preços abaixo são [FICTÍCIO].">
      <Rules
        items={[
          "O preço é por caixa: uma caixa é uma unidade.",
          "O atacado conta por variante: quantidades de modelos, tamanhos ou cores diferentes não se somam.",
          "A quantidade de faixas é configurada no admin. A última pode ser aberta.",
          "Atacado usa sempre o verde e os tokens wholesale.",
        ]}
      />
      <Block title="Tabela de faixas">
        <div className="grid gap-4 sm:grid-cols-2">
          <State label="Sem quantidade escolhida">
            <WholesaleTierTable tiers={TIERS} currencyCode="brl" locale="pt-BR" />
          </State>
          <State label="Faixa ativa (12 caixas)">
            <WholesaleTierTable tiers={TIERS} currencyCode="brl" locale="pt-BR" activeQuantity={12} />
          </State>
        </div>
      </Block>
      <Block title="Faltam N para o atacado">
        <div className="flex flex-col items-start gap-4">
          <State label="4 caixas no carrinho"><WholesaleProgress tiers={TIERS} quantity={4} /></State>
          <State label="Falta 1"><WholesaleProgress tiers={TIERS} quantity={9} /></State>
          <State label="Melhor faixa"><WholesaleProgress tiers={TIERS} quantity={50} /></State>
          <State label="Preço com atacado"><Price amount={4.9} wholesaleAmount={2.9} currencyCode="brl" locale="pt-BR" /></State>
        </div>
      </Block>
    </Section>
  )
}

const SHOTS = [
  "Caixa montada",
  "Detalhe do visor",
  "Detalhe do material",
]

export const Photo = ({ label }: { label: string }) => (
  <div className="flex aspect-square w-full items-center justify-center rounded-lg border border-border bg-muted p-3 text-center text-sm text-muted-foreground">
    [FICTÍCIO] {label}
  </div>
)

export function Fotos() {
  return (
    <Section id="fotos" title="Fotos de produto" lead="Ainda não há fotos reais. Os quadros abaixo são só marcadores.">
      <Rules
        items={[
          "Fundo claro neutro.",
          "Proporção fixa: 1:1 na listagem.",
          "Cada produto tem a foto da caixa montada e fotos de detalhe do visor e do material.",
          "Imagem ou produto de exemplo leva o rótulo [FICTÍCIO].",
          "Nada de imagens de terceiros.",
        ]}
      />
      <div className="grid max-w-2xl grid-cols-3 gap-4">
        {SHOTS.map((label) => (
          <Photo key={label} label={label} />
        ))}
      </div>
    </Section>
  )
}

const VOICE = [
  ["Botão", "Adicionar ao carrinho", "COMPRE JÁ!!!"],
  ["Erro", "Não foi possível calcular o frete. Confira o CEP e tente de novo.", "Erro 422: requisição inválida."],
  ["Estado vazio", "Seu carrinho está vazio. Veja as caixas disponíveis.", "Nada aqui."],
  ["Atacado", "Faltam 4 caixas para o preço de atacado.", "Só hoje! Corra antes que acabe!"],
] as const

export function TomDeVoz() {
  return (
    <Section id="tom-de-voz" title="Tom de voz" lead="Direto, próximo e confiável, em português do Brasil.">
      <Table head={["Situação", "Escreva assim", "Evite"]}>
        {VOICE.map(([where, yes, no]) => (
          <tr key={where}>
            <td className="font-medium">{where}</td>
            <td>{yes}</td>
            <td className="text-muted-foreground">{no}</td>
          </tr>
        ))}
      </Table>
      <Block title="Proibido">
        <Rules
          items={[
            'Urgência falsa ("só hoje!").',
            "Avaliação ou oferta inventada.",
            "Imagens ou textos reais de terceiros.",
          ]}
        />
      </Block>
    </Section>
  )
}
