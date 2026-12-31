import { defineWidgetConfig } from "@medusajs/admin-sdk"
import type { AdminOrder, DetailWidgetProps } from "@medusajs/framework/types"
import { Badge, Container, Heading, Table, Text } from "@medusajs/ui"
import { formatMoney, formatNumber } from "../lib/api"
import {
  HONORED_REASON_LABELS,
  OrderFreight,
  readOrderFreight,
} from "../lib/freight"

const days = (value: number) =>
  `${value} ${value === 1 ? "dia útil" : "dias úteis"}`

const Row = ({ label, value }: { label: string; value: string }) => (
  <div className="grid grid-cols-2 gap-x-4">
    <Text size="small" weight="plus">
      {label}
    </Text>
    <Text size="small" className="text-ui-fg-subtle">
      {value}
    </Text>
  </div>
)

const Freight = ({
  freight,
  currency,
}: {
  freight: OrderFreight
  currency: string
}) => {
  const { honored } = freight
  const current = honored?.current_quote
  return (
    <div className="flex flex-col gap-y-4 px-6 py-4">
      <div className="flex items-center justify-between gap-x-4">
        <Text size="small" weight="plus">
          {freight.carrier} · {freight.name}
        </Text>
        {freight.free_shipping && (
          <Badge size="2xsmall" color="green">
            Frete grátis
          </Badge>
        )}
      </div>
      {honored && (
        <div className="bg-ui-tag-orange-bg flex flex-col gap-y-1 rounded-md p-3">
          <Text size="small" weight="plus">
            Frete honrado
          </Text>
          <Text size="small">{HONORED_REASON_LABELS[honored.reason]}</Text>
        </div>
      )}
      <div className="flex flex-col gap-y-2">
        <Row
          label="Preço cobrado"
          value={formatMoney(freight.charged_price, currency)}
        />
        <Row
          label="Preço real"
          value={formatMoney(freight.real_price, currency)}
        />
        <Row label="Produção" value={days(freight.production_days)} />
        <Row label="Transportadora" value={days(freight.carrier_days)} />
        <Row label="Prazo total" value={days(freight.total_days)} />
      </div>
      {current && (
        <div className="flex flex-col gap-y-2">
          <Text size="small" weight="plus" className="text-ui-fg-subtle">
            Cotação atual na conclusão
          </Text>
          <Row
            label="Preço real"
            value={formatMoney(current.real_price, currency)}
          />
          <Row label="Transportadora" value={days(current.carrier_days)} />
          <Row label="Prazo total" value={days(current.total_days)} />
        </div>
      )}
      <Table>
        <Table.Header>
          <Table.Row>
            <Table.HeaderCell>Peso (kg)</Table.HeaderCell>
            <Table.HeaderCell>C × L × A (cm)</Table.HeaderCell>
            <Table.HeaderCell className="text-right">
              Valor declarado
            </Table.HeaderCell>
          </Table.Row>
        </Table.Header>
        <Table.Body>
          {freight.volumes.map((volume, index) => (
            <Table.Row key={index}>
              <Table.Cell>{formatNumber(volume.weight_kg)}</Table.Cell>
              <Table.Cell>
                {[volume.length_cm, volume.width_cm, volume.height_cm]
                  .map(formatNumber)
                  .join(" × ")}
              </Table.Cell>
              <Table.Cell className="text-right">
                {formatMoney(volume.insurance_value, currency)}
              </Table.Cell>
            </Table.Row>
          ))}
        </Table.Body>
      </Table>
    </div>
  )
}

const OrderFreightWidget = ({ data }: DetailWidgetProps<AdminOrder>) => {
  const list = readOrderFreight(data.shipping_methods)
  return (
    <Container className="divide-y p-0">
      <div className="px-6 py-4">
        <Heading level="h2">Frete</Heading>
      </div>
      {!list.length && (
        <Text size="small" className="text-ui-fg-subtle px-6 py-4">
          Este pedido não tem dados de frete do Melhor Envio.
        </Text>
      )}
      {list.map((freight) => (
        <Freight
          key={freight.id}
          freight={freight}
          currency={data.currency_code}
        />
      ))}
    </Container>
  )
}

export const config = defineWidgetConfig({
  zone: "order.details.side.after",
})

export default OrderFreightWidget
