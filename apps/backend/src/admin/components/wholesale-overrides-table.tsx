import { Badge, Label, Switch, Table, Text } from "@medusajs/ui"
import { useQuery } from "@tanstack/react-query"
import { useState } from "react"
import { Link } from "react-router-dom"
import { formatMoney, OVERRIDES_KEY } from "../lib/api"
import { sdk } from "../lib/sdk"

type Override = {
  variant_id: string
  variant_title: string
  product_id: string
  product_title: string
  tier_min_quantity: number
  unit_amount: number
  orphaned: boolean
}

export const WholesaleOverridesTable = ({
  currency,
}: {
  currency: string
}) => {
  const [onlyOrphans, setOnlyOrphans] = useState(false)
  const { data, isError } = useQuery({
    queryKey: [...OVERRIDES_KEY, "all", onlyOrphans],
    queryFn: () =>
      sdk.client.fetch<{ overrides: Override[] }>(
        "/admin/wholesale/overrides",
        { query: onlyOrphans ? { orphaned: "true" } : {} }
      ),
  })

  return (
    <div className="flex flex-col gap-y-4">
      <div className="flex items-center gap-x-2">
        <Switch
          id="only-orphans"
          checked={onlyOrphans}
          onCheckedChange={setOnlyOrphans}
        />
        <Label size="small" htmlFor="only-orphans">
          Só órfãs
        </Label>
      </div>
      {isError && (
        <Text size="small" className="text-ui-fg-error">
          Não foi possível carregar as sobrescritas.
        </Text>
      )}
      {data && !data.overrides.length && (
        <Text size="small" className="text-ui-fg-subtle">
          {onlyOrphans
            ? "Nenhuma sobrescrita órfã."
            : "Nenhuma sobrescrita cadastrada."}
        </Text>
      )}
      {!!data?.overrides.length && (
        <Table>
          <Table.Header>
            <Table.Row>
              <Table.HeaderCell>Produto</Table.HeaderCell>
              <Table.HeaderCell>Variante</Table.HeaderCell>
              <Table.HeaderCell>A partir de</Table.HeaderCell>
              <Table.HeaderCell>Preço próprio</Table.HeaderCell>
              <Table.HeaderCell>Situação</Table.HeaderCell>
            </Table.Row>
          </Table.Header>
          <Table.Body>
            {data.overrides.map((row) => (
              <Table.Row key={`${row.variant_id}-${row.tier_min_quantity}`}>
                <Table.Cell>
                  <Link
                    to={`/products/${row.product_id}`}
                    className="text-ui-fg-interactive hover:underline"
                  >
                    {row.product_title}
                  </Link>
                </Table.Cell>
                <Table.Cell>{row.variant_title}</Table.Cell>
                <Table.Cell>{row.tier_min_quantity}</Table.Cell>
                <Table.Cell>
                  {formatMoney(row.unit_amount, currency)}
                </Table.Cell>
                <Table.Cell>
                  <Badge size="2xsmall" color={row.orphaned ? "red" : "green"}>
                    {row.orphaned ? "Órfã" : "Ativa"}
                  </Badge>
                </Table.Cell>
              </Table.Row>
            ))}
          </Table.Body>
        </Table>
      )}
    </div>
  )
}
