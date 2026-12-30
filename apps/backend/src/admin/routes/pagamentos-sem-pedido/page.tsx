import { defineRouteConfig } from "@medusajs/admin-sdk"
import { ExclamationCircle } from "@medusajs/icons"
import {
  Badge,
  Button,
  Container,
  Heading,
  Table,
  Text,
  toast,
  usePrompt,
} from "@medusajs/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { formatCents } from "../../lib/payment-flags"
import { sdk } from "../../lib/sdk"

type UnplacedPayment = {
  id: string
  mp_order_id: string
  cart_id: string
  /** Valor-base pago, em reais. */
  amount: number
  reason: string
  resolved_at: string | null
  created_at: string
}

const URL = "/admin/pagamentos-sem-pedido"
const QUERY_KEY = ["unplaced-payments"]

const formatDateTime = (value: string) =>
  new Date(value).toLocaleString("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
  })

const UnplacedPaymentsPage = () => {
  const queryClient = useQueryClient()
  const { data, isError } = useQuery({
    queryKey: QUERY_KEY,
    queryFn: () =>
      sdk.client.fetch<{ unplaced_payments: UnplacedPayment[] }>(URL),
  })
  const resolve = useMutation({
    mutationFn: (id: string) =>
      sdk.client.fetch(`${URL}/${id}/resolver`, { method: "POST" }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: QUERY_KEY })
      toast.success("Marcado como resolvido.")
    },
    onError: () => toast.error("Não foi possível salvar. Tente de novo."),
  })

  const prompt = usePrompt()

  const confirmResolve = async (id: string) => {
    const confirmed = await prompt({
      title: "Marcar como resolvido?",
      description:
        "As tentativas automáticas de criar o pedido param e o carrinho continua bloqueado para um novo pagamento. Não dá para desfazer.",
      confirmText: "Marcar como resolvido",
      cancelText: "Cancelar",
      variant: "confirmation",
    })
    if (confirmed) {
      resolve.mutate(id)
    }
  }

  const rows = data?.unplaced_payments ?? []

  return (
    <Container className="divide-y p-0">
      <div className="px-6 py-4">
        <Heading level="h1">Pagamentos sem pedido</Heading>
        <Text size="small" className="text-ui-fg-subtle">
          Estorno ou produção se resolvem no painel do Mercado Pago ou com o
          cliente; marcar como resolvido não mexe em dinheiro.
        </Text>
      </div>
      {!rows.length && (
        <Text size="small" className="text-ui-fg-subtle px-6 py-4">
          {isError
            ? "Não foi possível carregar os pagamentos."
            : data
              ? "Nenhum pagamento sem pedido."
              : "Carregando..."}
        </Text>
      )}
      {!!rows.length && (
        <div className="overflow-x-auto">
          <Table>
            <Table.Header>
              <Table.Row>
                <Table.HeaderCell>Data</Table.HeaderCell>
                <Table.HeaderCell>Valor</Table.HeaderCell>
                <Table.HeaderCell>Order no MP e carrinho</Table.HeaderCell>
                <Table.HeaderCell>Motivo</Table.HeaderCell>
                <Table.HeaderCell>Situação</Table.HeaderCell>
              </Table.Row>
            </Table.Header>
            <Table.Body>
              {rows.map((row) => (
                <Table.Row key={row.id}>
                  <Table.Cell>{formatDateTime(row.created_at)}</Table.Cell>
                  <Table.Cell>
                    {formatCents(Math.round(row.amount * 100))}
                  </Table.Cell>
                  <Table.Cell>
                    <div className="flex flex-col py-1">
                      <span>{row.mp_order_id}</span>
                      <span className="text-ui-fg-subtle">{row.cart_id}</span>
                    </div>
                  </Table.Cell>
                  <Table.Cell className="max-w-xs whitespace-normal break-words py-1">
                    {row.reason}
                  </Table.Cell>
                  <Table.Cell>
                    {row.resolved_at ? (
                      <Badge size="2xsmall" color="green">
                        Resolvido em {formatDateTime(row.resolved_at)}
                      </Badge>
                    ) : (
                      <Button
                        size="small"
                        variant="secondary"
                        type="button"
                        isLoading={
                          resolve.isPending && resolve.variables === row.id
                        }
                        disabled={resolve.isPending}
                        onClick={() => confirmResolve(row.id)}
                      >
                        Marcar como resolvido
                      </Button>
                    )}
                  </Table.Cell>
                </Table.Row>
              ))}
            </Table.Body>
          </Table>
        </div>
      )}
    </Container>
  )
}

export const config = defineRouteConfig({
  label: "Pagamentos sem pedido",
  icon: ExclamationCircle,
})

export default UnplacedPaymentsPage
