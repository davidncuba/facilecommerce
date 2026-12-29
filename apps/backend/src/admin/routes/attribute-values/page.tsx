import { defineRouteConfig } from "@medusajs/admin-sdk"
import { Swatch } from "@medusajs/icons"
import {
  Badge,
  Button,
  Container,
  Heading,
  Input,
  Select,
  Table,
  Tabs,
  Text,
  toast,
  usePrompt,
} from "@medusajs/ui"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import {
  ATTRIBUTE_KIND_LABELS,
  ATTRIBUTE_STATUS_LABELS,
  ATTRIBUTES_KEY,
  AttributeKind,
  AttributeStatus,
  AttributeValue,
  errorStatus,
  parseIssues,
  useAttributeValues,
} from "../../lib/api"
import { sdk } from "../../lib/sdk"

const KINDS = Object.keys(ATTRIBUTE_KIND_LABELS) as AttributeKind[]
const STATUSES = Object.keys(ATTRIBUTE_STATUS_LABELS) as AttributeStatus[]

/** Erro de criação ou renomeação, para mostrar junto do campo. */
const labelError = (error: unknown) => {
  const status = errorStatus(error)
  if (!status || status >= 500) {
    return "Não foi possível salvar. Tente de novo."
  }
  const message = parseIssues(error)
    .map((issue) => issue.message)
    .join(" ")
  return /already exists/i.test(message)
    ? "Já existe um valor com esse nome."
    : message
}

const useInvalidate = () => {
  const queryClient = useQueryClient()
  return () => queryClient.invalidateQueries({ queryKey: ATTRIBUTES_KEY })
}

const CreateForm = ({ kind }: { kind: AttributeKind }) => {
  const invalidate = useInvalidate()
  const [label, setLabel] = useState("")
  const [error, setError] = useState("")

  const create = useMutation({
    mutationFn: () =>
      sdk.client.fetch("/admin/attribute-values", {
        method: "POST",
        body: { kind, label },
      }),
    onSuccess: async () => {
      setLabel("")
      await invalidate()
      toast.success("Valor criado.")
    },
    onError: (e) => setError(labelError(e)),
  })

  return (
    <form
      className="flex flex-col gap-y-1"
      onSubmit={(event) => {
        event.preventDefault()
        create.mutate()
      }}
    >
      <div className="flex gap-x-2">
        <Input
          size="small"
          aria-label={`Novo valor de ${ATTRIBUTE_KIND_LABELS[kind]}`}
          aria-invalid={!!error}
          placeholder="Nome do novo valor"
          value={label}
          onChange={(event) => {
            setLabel(event.target.value)
            setError("")
          }}
        />
        <Button size="small" type="submit" isLoading={create.isPending}>
          Criar
        </Button>
      </div>
      {error && (
        <Text size="xsmall" className="text-ui-fg-error">
          {error}
        </Text>
      )}
    </form>
  )
}

const ValueRow = ({ value }: { value: AttributeValue }) => {
  const invalidate = useInvalidate()
  const prompt = usePrompt()
  const [editing, setEditing] = useState<string | null>(null)
  const [error, setError] = useState("")
  // Recusa de valor em uso: a mensagem traz os produtos e fica na linha.
  const [inUse, setInUse] = useState("")

  /** O 409 fica na linha; os outros erros vão para o aviso. */
  const showError = (e: unknown) => {
    if (errorStatus(e) === 409) {
      setInUse(labelError(e))
    } else {
      toast.error(labelError(e))
    }
  }

  const update = useMutation({
    mutationFn: (body: { label?: string; status?: AttributeStatus }) => {
      setInUse("")
      return sdk.client.fetch(`/admin/attribute-values/${value.id}`, {
        method: "POST",
        body,
      })
    },
    onSuccess: async () => {
      await invalidate()
      setEditing(null)
      toast.success("Valor atualizado.")
    },
    onError: (e, body) => {
      if (body.label !== undefined) {
        setError(labelError(e))
      } else {
        showError(e)
      }
    },
  })

  const remove = useMutation({
    mutationFn: () => {
      setInUse("")
      return sdk.client.fetch(`/admin/attribute-values/${value.id}`, {
        method: "DELETE",
      })
    },
    onSuccess: async () => {
      await invalidate()
      toast.success("Valor excluído.")
    },
    onError: showError,
  })

  const confirmRemove = async () => {
    const confirmed = await prompt({
      title: "Excluir valor?",
      description: `"${value.label}" deixará de estar disponível.`,
      confirmText: "Excluir",
      cancelText: "Cancelar",
    })
    if (confirmed) {
      remove.mutate()
    }
  }

  return (
    <Table.Row>
      <Table.Cell>
        {editing === null ? (
          <div className="flex flex-col gap-y-1 py-2">
            <span>{value.label}</span>
            {inUse && (
              <Text
                size="xsmall"
                role="alert"
                className="text-ui-fg-error whitespace-normal"
              >
                {inUse}
              </Text>
            )}
          </div>
        ) : (
          <form
            className="flex flex-col gap-y-1 py-1"
            onSubmit={(event) => {
              event.preventDefault()
              update.mutate({ label: editing })
            }}
          >
            <div className="flex gap-x-2">
              <Input
                autoFocus
                size="small"
                aria-label={`Novo nome de ${value.label}`}
                aria-invalid={!!error}
                value={editing}
                onChange={(event) => {
                  setEditing(event.target.value)
                  setError("")
                }}
              />
              <Button size="small" type="submit" isLoading={update.isPending}>
                Salvar
              </Button>
              <Button
                size="small"
                variant="secondary"
                type="button"
                onClick={() => {
                  setEditing(null)
                  setError("")
                }}
              >
                Cancelar
              </Button>
            </div>
            {error && (
              <Text size="xsmall" className="text-ui-fg-error">
                {error}
              </Text>
            )}
          </form>
        )}
      </Table.Cell>
      <Table.Cell>{value.slug}</Table.Cell>
      <Table.Cell>
        <Badge
          size="2xsmall"
          color={value.status === "active" ? "green" : "orange"}
        >
          {ATTRIBUTE_STATUS_LABELS[value.status]}
        </Badge>
      </Table.Cell>
      <Table.Cell>
        <div className="flex items-center justify-end gap-x-2">
          <div className="w-32">
            <Select
              size="small"
              value={value.status}
              onValueChange={(status) =>
                update.mutate({ status: status as AttributeStatus })
              }
            >
              <Select.Trigger aria-label={`Status de ${value.label}`}>
                <Select.Value />
              </Select.Trigger>
              <Select.Content>
                {STATUSES.map((status) => (
                  <Select.Item key={status} value={status}>
                    {ATTRIBUTE_STATUS_LABELS[status]}
                  </Select.Item>
                ))}
              </Select.Content>
            </Select>
          </div>
          <Button
            size="small"
            variant="secondary"
            type="button"
            onClick={() => setEditing(value.label)}
          >
            Renomear
          </Button>
          <Button
            size="small"
            variant="danger"
            type="button"
            isLoading={remove.isPending}
            onClick={confirmRemove}
          >
            Excluir
          </Button>
        </div>
      </Table.Cell>
    </Table.Row>
  )
}

const AttributeValuesPage = () => {
  const { data, isError } = useAttributeValues()

  return (
    <Container className="divide-y p-0">
      <div className="px-6 py-4">
        <Heading level="h1">Atributos</Heading>
      </div>
      <Tabs defaultValue="material" className="px-6 py-4">
        <Tabs.List>
          {KINDS.map((kind) => (
            <Tabs.Trigger key={kind} value={kind}>
              {ATTRIBUTE_KIND_LABELS[kind]}
            </Tabs.Trigger>
          ))}
        </Tabs.List>
        {KINDS.map((kind) => {
          const values =
            data?.attribute_values.filter((value) => value.kind === kind) ?? []
          return (
            <Tabs.Content
              key={kind}
              value={kind}
              className="flex flex-col gap-y-4 pt-4"
            >
              <CreateForm kind={kind} />
              {!values.length && (
                <Text size="small" className="text-ui-fg-subtle">
                  {isError
                    ? "Não foi possível carregar os valores."
                    : data
                      ? "Nenhum valor cadastrado."
                      : "Carregando..."}
                </Text>
              )}
              {!!values.length && (
                <Table>
                  <Table.Header>
                    <Table.Row>
                      <Table.HeaderCell>Nome</Table.HeaderCell>
                      <Table.HeaderCell>Slug</Table.HeaderCell>
                      <Table.HeaderCell>Status</Table.HeaderCell>
                      <Table.HeaderCell />
                    </Table.Row>
                  </Table.Header>
                  <Table.Body>
                    {values.map((value) => (
                      <ValueRow key={value.id} value={value} />
                    ))}
                  </Table.Body>
                </Table>
              )}
            </Tabs.Content>
          )
        })}
      </Tabs>
    </Container>
  )
}

export const config = defineRouteConfig({
  label: "Atributos",
  icon: Swatch,
})

export default AttributeValuesPage
