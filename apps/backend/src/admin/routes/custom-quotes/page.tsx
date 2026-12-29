import { defineRouteConfig } from "@medusajs/admin-sdk"
import { Envelope } from "@medusajs/icons"
import {
  Badge,
  Button,
  Container,
  Drawer,
  Heading,
  Select,
  Table,
  Text,
  toast,
} from "@medusajs/ui"
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query"
import { useState } from "react"
import { sdk } from "../../lib/sdk"

type QuoteStatus = "novo" | "em_contato" | "fechado" | "perdido"
type QuotePurpose = "docinhos" | "ovo_de_colher" | "presente" | "outro"

type CustomQuote = {
  id: string
  name: string
  phone: string
  email: string
  company: string | null
  purpose: QuotePurpose | null
  approx_measure: string | null
  quantity: number
  with_brand: boolean | null
  desired_date: string | null
  message: string | null
  status: QuoteStatus
  created_at: string
}

const STATUS_LABELS: Record<QuoteStatus, string> = {
  novo: "Novo",
  em_contato: "Em contato",
  fechado: "Fechado",
  perdido: "Perdido",
}

const STATUS_COLORS = {
  novo: "blue",
  em_contato: "orange",
  fechado: "green",
  perdido: "grey",
} as const

const PURPOSE_LABELS: Record<QuotePurpose, string> = {
  docinhos: "Docinhos",
  ovo_de_colher: "Ovo de colher",
  presente: "Presente",
  outro: "Outro",
}

const STATUSES = Object.keys(STATUS_LABELS) as QuoteStatus[]
const PAGE_SIZE = 20
const QUERY_KEY = ["custom-quotes"]

const formatDateTime = (value: string) =>
  new Date(value).toLocaleString("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
  })

/** A data desejada não tem hora: lida em UTC para não voltar um dia. */
const formatDay = (value: string) =>
  new Date(value).toLocaleDateString("pt-BR", { timeZone: "UTC" })

const StatusBadge = ({ status }: { status: QuoteStatus }) => (
  <Badge size="2xsmall" color={STATUS_COLORS[status]}>
    {STATUS_LABELS[status]}
  </Badge>
)

const Field = ({ label, value }: { label: string; value: string | null }) => (
  <div className="grid grid-cols-3 gap-x-4 py-2">
    <Text size="small" weight="plus">
      {label}
    </Text>
    <Text
      size="small"
      className="text-ui-fg-subtle col-span-2 whitespace-pre-wrap break-words"
    >
      {value || "-"}
    </Text>
  </div>
)

const QuoteDetail = ({ quote }: { quote: CustomQuote }) => {
  const queryClient = useQueryClient()
  const [status, setStatus] = useState(quote.status)

  const update = useMutation({
    mutationFn: (next: QuoteStatus) =>
      sdk.client.fetch(`/admin/custom-quotes/${quote.id}`, {
        method: "POST",
        body: { status: next },
      }),
    onSuccess: async (_data, next) => {
      setStatus(next)
      await queryClient.invalidateQueries({ queryKey: QUERY_KEY })
      toast.success("Status atualizado.")
    },
    onError: () => toast.error("Não foi possível salvar. Tente de novo."),
  })

  const withBrand =
    quote.with_brand === null ? null : quote.with_brand ? "Sim" : "Não"

  return (
    <Drawer.Body className="overflow-y-auto">
      <div className="mb-4 flex items-center justify-between gap-x-4">
        <Text size="small" weight="plus">
          Status
        </Text>
        <div className="w-48">
          <Select
            size="small"
            value={status}
            disabled={update.isPending}
            onValueChange={(next) => update.mutate(next as QuoteStatus)}
          >
            <Select.Trigger aria-label="Status do pedido">
              <Select.Value />
            </Select.Trigger>
            <Select.Content>
              {STATUSES.map((item) => (
                <Select.Item key={item} value={item}>
                  {STATUS_LABELS[item]}
                </Select.Item>
              ))}
            </Select.Content>
          </Select>
        </div>
      </div>
      <div className="divide-y">
        <Field label="Recebido em" value={formatDateTime(quote.created_at)} />
        <Field label="Nome" value={quote.name} />
        <Field label="Telefone" value={quote.phone} />
        <Field label="E-mail" value={quote.email} />
        <Field label="Empresa" value={quote.company} />
        <Field
          label="Finalidade"
          value={quote.purpose && PURPOSE_LABELS[quote.purpose]}
        />
        <Field label="Medida aproximada" value={quote.approx_measure} />
        <Field label="Quantidade" value={String(quote.quantity)} />
        <Field label="Com a marca" value={withBrand} />
        <Field
          label="Data desejada"
          value={quote.desired_date && formatDay(quote.desired_date)}
        />
        <Field label="Mensagem" value={quote.message} />
      </div>
    </Drawer.Body>
  )
}

const CustomQuotesPage = () => {
  const [status, setStatus] = useState<QuoteStatus | "all">("all")
  const [page, setPage] = useState(0)
  const [selected, setSelected] = useState<CustomQuote | null>(null)

  const query = {
    limit: PAGE_SIZE,
    offset: page * PAGE_SIZE,
    ...(status !== "all" && { status }),
  }
  const { data, isError } = useQuery({
    queryKey: [...QUERY_KEY, query],
    queryFn: () =>
      sdk.client.fetch<{ custom_quotes: CustomQuote[]; count: number }>(
        "/admin/custom-quotes",
        { query }
      ),
    placeholderData: keepPreviousData,
  })

  const quotes = data?.custom_quotes ?? []
  const count = data?.count ?? 0
  const pageCount = Math.ceil(count / PAGE_SIZE)

  return (
    <Container className="divide-y p-0">
      <div className="flex items-center justify-between px-6 py-4">
        <Heading level="h1">Personalizadas</Heading>
        <div className="w-48">
          <Select
            size="small"
            value={status}
            onValueChange={(next) => {
              setStatus(next as QuoteStatus | "all")
              setPage(0)
            }}
          >
            <Select.Trigger aria-label="Filtrar por status">
              <Select.Value />
            </Select.Trigger>
            <Select.Content>
              <Select.Item value="all">Todos os status</Select.Item>
              {STATUSES.map((item) => (
                <Select.Item key={item} value={item}>
                  {STATUS_LABELS[item]}
                </Select.Item>
              ))}
            </Select.Content>
          </Select>
        </div>
      </div>
      {!quotes.length && (
        <Text size="small" className="text-ui-fg-subtle px-6 py-4">
          {isError
            ? "Não foi possível carregar os pedidos."
            : data
              ? "Nenhum pedido encontrado."
              : "Carregando..."}
        </Text>
      )}
      {!!quotes.length && (
        <div>
          <Table>
            <Table.Header>
              <Table.Row>
                <Table.HeaderCell>Data</Table.HeaderCell>
                <Table.HeaderCell>Nome</Table.HeaderCell>
                <Table.HeaderCell>Contato</Table.HeaderCell>
                <Table.HeaderCell>Quantidade</Table.HeaderCell>
                <Table.HeaderCell>Status</Table.HeaderCell>
                <Table.HeaderCell />
              </Table.Row>
            </Table.Header>
            <Table.Body>
              {quotes.map((quote) => (
                <Table.Row
                  key={quote.id}
                  className="cursor-pointer"
                  onClick={() => setSelected(quote)}
                >
                  <Table.Cell>{formatDateTime(quote.created_at)}</Table.Cell>
                  <Table.Cell>{quote.name}</Table.Cell>
                  <Table.Cell>
                    <div className="flex flex-col py-1">
                      <span>{quote.phone}</span>
                      <span className="text-ui-fg-subtle">{quote.email}</span>
                    </div>
                  </Table.Cell>
                  <Table.Cell>
                    {quote.quantity.toLocaleString("pt-BR")}
                  </Table.Cell>
                  <Table.Cell>
                    <StatusBadge status={quote.status} />
                  </Table.Cell>
                  <Table.Cell className="text-right">
                    <Button size="small" variant="secondary" type="button">
                      Ver
                    </Button>
                  </Table.Cell>
                </Table.Row>
              ))}
            </Table.Body>
          </Table>
          <Table.Pagination
            count={count}
            pageSize={PAGE_SIZE}
            pageIndex={page}
            pageCount={pageCount}
            canPreviousPage={page > 0}
            canNextPage={page + 1 < pageCount}
            previousPage={() => setPage(page - 1)}
            nextPage={() => setPage(page + 1)}
            translations={{
              of: "de",
              results: "pedidos",
              pages: "páginas",
              prev: "Anterior",
              next: "Próxima",
            }}
          />
        </div>
      )}
      <Drawer
        open={!!selected}
        onOpenChange={(open) => !open && setSelected(null)}
      >
        <Drawer.Content>
          <Drawer.Header>
            <Drawer.Title>Pedido de orçamento</Drawer.Title>
          </Drawer.Header>
          {selected && <QuoteDetail key={selected.id} quote={selected} />}
        </Drawer.Content>
      </Drawer>
    </Container>
  )
}

export const config = defineRouteConfig({
  label: "Personalizadas",
  icon: Envelope,
})

export default CustomQuotesPage
