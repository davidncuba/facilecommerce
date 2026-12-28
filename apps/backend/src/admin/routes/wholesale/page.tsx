import { defineRouteConfig } from "@medusajs/admin-sdk"
import { CurrencyDollar } from "@medusajs/icons"
import { Badge, Container, Heading, Text } from "@medusajs/ui"
import { WholesaleOverridesTable } from "../../components/wholesale-overrides-table"
import { WholesaleTiersEditor } from "../../components/wholesale-tiers-editor"
import { useTiers } from "../../lib/api"

const WholesalePage = () => {
  const { data, isError } = useTiers()

  return (
    <div className="flex flex-col gap-y-3">
      <Container className="divide-y p-0">
        <div className="flex items-center justify-between px-6 py-4">
          <Heading level="h1">Atacado</Heading>
          {data && (
            <Badge color={data.enabled ? "green" : "grey"}>
              {data.enabled ? "Ligado" : "Desligado"}
            </Badge>
          )}
        </div>
        {data && !data.enabled && (
          <Text size="small" className="px-6 py-4">
            Atacado desligado para esta loja
          </Text>
        )}
        <div className="flex flex-col gap-y-4 px-6 py-4">
          <Heading level="h2">Faixas padrão</Heading>
          {!data && (
            <Text size="small" className="text-ui-fg-subtle">
              {isError
                ? "Não foi possível carregar as faixas."
                : "Carregando..."}
            </Text>
          )}
          {data && (
            <WholesaleTiersEditor
              key={JSON.stringify(data.tiers)}
              tiers={data.tiers}
              disabled={!data.enabled}
            />
          )}
        </div>
      </Container>
      <Container className="divide-y p-0">
        <div className="px-6 py-4">
          <Heading level="h2">Sobrescritas por variante</Heading>
          <Text size="small" className="text-ui-fg-subtle">
            Preços com quantidade mínima editados no editor de preços do produto
            são substituídos no próximo recálculo.
          </Text>
        </div>
        <div className="px-6 py-4">
          {data && <WholesaleOverridesTable currency={data.currency_code} />}
        </div>
      </Container>
    </div>
  )
}

export const config = defineRouteConfig({
  label: "Atacado",
  icon: CurrencyDollar,
})

export default WholesalePage
