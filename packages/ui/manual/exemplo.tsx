import { Button } from "@facilecommerce/ui/components/button"
import { Price } from "@facilecommerce/ui/components/price"
import { ProductCard } from "@facilecommerce/ui/components/product-card"
import { QuantitySelector } from "@facilecommerce/ui/components/quantity-selector"
import { WholesaleProgress } from "@facilecommerce/ui/components/wholesale-progress"
import { WholesaleTierTable } from "@facilecommerce/ui/components/wholesale-tier-table"
import { ShoppingCart } from "lucide-react"
import { Photo, TIERS } from "./guias"
import { Footer, Header } from "./loja"
import { Block, Section } from "./shared"

const PRODUCTS = [
  ["[FICTÍCIO] Caixa com visor", "19 x 15 x 6 cm", 4.9, 2.9],
  ["[FICTÍCIO] Caixa para 6 doces", "16 x 11 x 4 cm", 3.5, 2.1],
  ["[FICTÍCIO] Caixa presente", "20 x 20 x 10 cm", 7.9, 5.4],
  ["[FICTÍCIO] Caixa mini", "8 x 8 x 5 cm", 1.9, 1.2],
] as const

export function Exemplo() {
  return (
    <Section id="exemplo" title="Telas de exemplo" lead="Montadas só com o design system. Produtos, preços e fotos são [FICTÍCIO].">
      <Block title="Listagem">
        <div className="flex flex-col gap-4 rounded-xl border border-border p-4">
          <Header />
          <h4 className="text-xl font-bold">Caixas</h4>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {PRODUCTS.map(([title, subtitle, price, wholesale]) => (
              <ProductCard
                key={title}
                href="#exemplo"
                title={title}
                subtitle={subtitle}
                imageAlt=""
                price={price}
                wholesaleFromAmount={wholesale}
                wholesaleFromQuantity={50}
              />
            ))}
          </div>
          <Footer />
        </div>
      </Block>

      <Block title="Página de produto">
        <div className="grid gap-8 rounded-xl border border-border p-4 lg:grid-cols-2">
          <div className="flex min-w-0 flex-col gap-3">
            <Photo label="Caixa montada" />
            <div className="grid grid-cols-3 gap-3">
              <Photo label="Visor" />
              <Photo label="Material" />
              <Photo label="Aberta" />
            </div>
          </div>
          <div className="flex min-w-0 flex-col gap-4">
            <h4 className="text-2xl font-extrabold">[FICTÍCIO] Caixa com visor</h4>
            <p className="text-sm text-muted-foreground">19 x 15 x 6 cm. Preço por caixa.</p>
            <Price amount={4.9} wholesaleAmount={3.9} currencyCode="brl" locale="pt-BR" />
            <div className="flex flex-wrap gap-3">
              <QuantitySelector value={6} min={1} step={1} onChange={() => {}} />
              <Button size="lg">
                <ShoppingCart aria-hidden />
                Adicionar ao carrinho
              </Button>
            </div>
            <WholesaleProgress tiers={TIERS} quantity={6} />
            <WholesaleTierTable tiers={TIERS} currencyCode="brl" locale="pt-BR" activeQuantity={6} />
          </div>
        </div>
      </Block>
    </Section>
  )
}
