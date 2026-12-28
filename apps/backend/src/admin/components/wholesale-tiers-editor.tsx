import { Button, Checkbox, Input, Label, Table, Text, toast } from "@medusajs/ui"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useRef, useState } from "react"
import {
  errorStatus,
  formatNumber,
  OVERRIDES_KEY,
  parseIssues,
  RECALCULATION_ERROR,
  Tier,
  TIERS_KEY,
  TiersResponse,
  toastSaveError,
} from "../lib/api"
import { parseNumber } from "../lib/parse-number"
import { sdk } from "../lib/sdk"

type Row = {
  key: number
  min: string
  max: string
  unlimited: boolean
  percent: string
}

type Column = "min" | "max" | "percent"

const COLUMN_BY_FIELD: Record<string, Column> = {
  min_quantity: "min",
  max_quantity: "max",
  discount_percent: "percent",
}

const PERCENT_ERROR = "Informe um desconto maior que 0 e menor que 100."

/** Regras entre faixas não trazem o caminho: a mensagem cita o início. */
const rowOfMessage = (message: string, tiers: Tier[]) => {
  const start =
    /a próxima faixa precisa começar em (\d+)/.test(message) &&
    /Há um buraco entre \d+ e (\d+)/.exec(message)?.[1]
  const own = /A faixa que começa em (\d+)/.exec(message)?.[1]
  const min = Number(start || own)
  return tiers.findIndex((tier) => tier.min_quantity === min)
}

export const WholesaleTiersEditor = ({
  tiers,
  disabled,
}: {
  tiers: Tier[]
  disabled: boolean
}) => {
  const queryClient = useQueryClient()
  const nextKey = useRef(tiers.length)
  const [rows, setRows] = useState<Row[]>(() =>
    tiers.map((tier, key) => ({
      key,
      min: String(tier.min_quantity),
      max: tier.max_quantity === null ? "" : String(tier.max_quantity),
      unlimited: tier.max_quantity === null,
      percent: formatNumber(tier.discount_percent),
    }))
  )
  // Chave "linha.coluna"; "linha.row" é o erro da faixa inteira.
  const [errors, setErrors] = useState<Record<string, string>>({})

  const update = (key: number, change: Partial<Row>) => {
    setRows(rows.map((r) => (r.key === key ? { ...r, ...change } : r)))
    setErrors({})
  }

  const add = () => {
    const last = rows[rows.length - 1]
    const lastMax = last && !last.unlimited ? parseNumber(last.max) : null
    setRows([
      ...rows,
      {
        key: nextKey.current++,
        min: lastMax ? String(lastMax + 1) : "",
        max: "",
        unlimited: true,
        percent: "",
      },
    ])
    setErrors({})
  }

  const save = useMutation({
    mutationFn: (body: { tiers: Tier[] }) =>
      sdk.client.fetch<TiersResponse>("/admin/wholesale/tiers", {
        method: "POST",
        body,
      }),
    onSuccess: async (data) => {
      queryClient.setQueryData(TIERS_KEY, data)
      await queryClient.invalidateQueries({ queryKey: OVERRIDES_KEY })
      toast.success("Faixas salvas e preços recalculados.")
    },
    onError: (error, sent) => {
      const status = errorStatus(error)
      if (status === 409) {
        queryClient.invalidateQueries({ queryKey: TIERS_KEY })
        return
      }
      const fieldErrors: Record<string, string> = {}
      const rest: string[] = []
      if (status === 400) {
        for (const { path, message } of parseIssues(error)) {
          const index =
            path[0] === "tiers"
              ? Number(path[1])
              : rowOfMessage(message, sent.tiers)
          const row = rows[index]
          if (row) {
            const column = COLUMN_BY_FIELD[path[2]] ?? "row"
            // Os limites do percentual são exclusivos; o texto genérico não.
            fieldErrors[`${row.key}.${column}`] =
              column === "percent" ? PERCENT_ERROR : message
          } else {
            rest.push(message)
          }
        }
      }
      setErrors(fieldErrors)
      if (rest.length) {
        toast.error(rest.join(" "))
      } else if (!Object.keys(fieldErrors).length) {
        toastSaveError(error, RECALCULATION_ERROR)
      }
    },
  })

  const submit = () => {
    const invalid: Record<string, string> = {}
    const read = (key: number, column: Column, value: string) => {
      const number = parseNumber(value)
      if (number === null || Number.isNaN(number)) {
        invalid[`${key}.${column}`] = "Informe um número."
      }
      return number as number
    }
    const body = rows.map((row) => ({
      min_quantity: read(row.key, "min", row.min),
      max_quantity: row.unlimited ? null : read(row.key, "max", row.max),
      discount_percent: read(row.key, "percent", row.percent),
    }))
    setErrors(invalid)
    if (!Object.keys(invalid).length) {
      save.mutate({ tiers: body })
    }
  }

  const cell = (row: Row, column: Column, label: string, index: number) => (
    <div className="flex flex-col gap-y-1 py-1">
      <Input
        size="small"
        inputMode="decimal"
        aria-label={`${label} da faixa ${index + 1}`}
        aria-invalid={!!errors[`${row.key}.${column}`]}
        disabled={disabled || (column === "max" && row.unlimited)}
        placeholder={column === "max" && row.unlimited ? "sem limite" : ""}
        value={column === "max" && row.unlimited ? "" : row[column]}
        onChange={(event) => update(row.key, { [column]: event.target.value })}
      />
      {errors[`${row.key}.${column}`] && (
        <Text size="xsmall" className="text-ui-fg-error">
          {errors[`${row.key}.${column}`]}
        </Text>
      )}
    </div>
  )

  return (
    <form
      className="flex flex-col gap-y-4"
      onSubmit={(event) => {
        event.preventDefault()
        submit()
      }}
    >
      <Table>
        <Table.Header>
          <Table.Row>
            <Table.HeaderCell>Quantidade inicial</Table.HeaderCell>
            <Table.HeaderCell>Quantidade final</Table.HeaderCell>
            <Table.HeaderCell>Sem limite</Table.HeaderCell>
            <Table.HeaderCell>Desconto (%)</Table.HeaderCell>
            <Table.HeaderCell />
          </Table.Row>
        </Table.Header>
        <Table.Body>
          {rows.map((row, index) => (
            <Table.Row key={row.key}>
              <Table.Cell>
                {cell(row, "min", "Quantidade inicial", index)}
                {errors[`${row.key}.row`] && (
                  <Text size="xsmall" className="text-ui-fg-error pb-1">
                    {errors[`${row.key}.row`]}
                  </Text>
                )}
              </Table.Cell>
              <Table.Cell>
                {cell(row, "max", "Quantidade final", index)}
              </Table.Cell>
              <Table.Cell>
                <div className="flex items-center gap-x-2">
                  <Checkbox
                    id={`tier-unlimited-${row.key}`}
                    disabled={disabled}
                    checked={row.unlimited}
                    onCheckedChange={(checked) =>
                      update(row.key, { unlimited: checked === true })
                    }
                  />
                  <Label size="small" htmlFor={`tier-unlimited-${row.key}`}>
                    sem limite
                  </Label>
                </div>
              </Table.Cell>
              <Table.Cell>{cell(row, "percent", "Desconto", index)}</Table.Cell>
              <Table.Cell>
                <Button
                  size="small"
                  variant="transparent"
                  type="button"
                  disabled={disabled}
                  aria-label={`Remover faixa ${index + 1}`}
                  onClick={() => {
                    setRows(rows.filter((r) => r.key !== row.key))
                    setErrors({})
                  }}
                >
                  Remover
                </Button>
              </Table.Cell>
            </Table.Row>
          ))}
        </Table.Body>
      </Table>
      <div className="flex justify-between">
        <Button
          size="small"
          variant="secondary"
          type="button"
          disabled={disabled}
          onClick={add}
        >
          Adicionar faixa
        </Button>
        <Button
          size="small"
          type="submit"
          disabled={disabled}
          isLoading={save.isPending}
        >
          Salvar faixas
        </Button>
      </div>
    </form>
  )
}
