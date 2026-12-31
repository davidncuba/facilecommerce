import {
  Button,
  clx,
  Input,
  Label,
  Select,
  Text,
  toast,
} from "@medusajs/ui"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import {
  ATTRIBUTE_KIND_LABELS,
  ATTRIBUTE_STATUS_LABELS,
  AttributeKind,
  AttributeValue,
  errorStatus,
  formatNumber,
  parseIssues,
} from "../lib/api"
import { parseNumber } from "../lib/parse-number"
import { sdk } from "../lib/sdk"

type AttrRef = { id: string; label: string; slug: string }

const ATTRIBUTE_FIELDS: AttributeKind[] = ["material", "color", "window_type"]

const NUMBER_FIELDS = [
  ["grammage_gsm", "Gramatura (g/m²)"],
  ["assembled_length_cm", "Comprimento montado (cm)"],
  ["assembled_width_cm", "Largura montada (cm)"],
  ["assembled_height_cm", "Altura montada (cm)"],
  ["min_quantity", "Quantidade mínima"],
  ["step_quantity", "Passo (múltiplo)"],
  ["production_days", "Prazo de produção (dias)"],
] as const

type NumberField = (typeof NUMBER_FIELDS)[number][0]

export type SpecRecord = Record<AttributeKind, AttrRef | null> &
  Record<NumberField, number | null>

export type ProductSpecsResponse = {
  product: SpecRecord | null
  variants: {
    variant_id: string
    title: string
    spec: SpecRecord | null
    shipping: VariantShipping
    computed_weight_g: number | null
  }[]
}

/** As medidas nativas da variante que o frete usa. */
export type VariantShipping = {
  length: number | null
  width: number | null
  height: number | null
  weight: number | null
}

export const specsKey = (productId: string) => ["product-specs", productId]

/** Valor digitado de cada campo; null é "não definido" (herda, na variante). */
type Draft = Record<string, string | null>

const toDraft = (spec: SpecRecord | null): Draft => {
  const draft: Draft = {}
  for (const kind of ATTRIBUTE_FIELDS) {
    draft[kind] = spec?.[kind]?.id ?? null
  }
  for (const [key] of NUMBER_FIELDS) {
    const value = spec?.[key] ?? null
    draft[key] = value === null ? null : formatNumber(value)
  }
  return draft
}

const NONE = "__none__"

const defaults: Partial<Record<NumberField, number>> = {
  min_quantity: 1,
  step_quantity: 1,
}

const measure = (value: number | null) =>
  value === null ? "não informado" : formatNumber(value)

/** Só leitura: os campos são editados nos atributos da variante. */
export const ShippingData = ({
  shipping: { length, width, height, weight },
  computedWeight,
}: {
  shipping: VariantShipping
  computedWeight: number | null
}) => {
  const calculated =
    computedWeight === null
      ? "não informado (falta o tamanho da folha ou a gramatura)"
      : `calculado: ${formatNumber(computedWeight)}`
  const rows = [
    [
      "Folha aberta (cm)",
      length === null && width === null
        ? "não informado"
        : `${measure(length)} × ${measure(width)}`,
    ],
    ["Espessura por unidade (cm)", measure(height)],
    // Peso zero conta como vazio, como na cotação.
    ["Peso por unidade (g)", weight ? formatNumber(weight) : calculated],
  ]
  return (
    <dl className="grid grid-cols-1 gap-4 md:grid-cols-3">
      {rows.map(([label, value]) => (
        <div key={label} className="flex flex-col gap-y-1">
          <Text asChild size="small" weight="plus">
            <dt>{label}</dt>
          </Text>
          <Text asChild size="small" className="text-ui-fg-subtle">
            <dd>{value}</dd>
          </Text>
        </div>
      ))}
    </dl>
  )
}

type SpecFormProps = {
  productId: string
  /** Sem `variantId`, o formulário é o padrão do produto. */
  variantId?: string
  spec: SpecRecord | null
  productSpec: SpecRecord | null
  attributes: AttributeValue[]
  /** Campos da variante que vêm de uma opção do produto, com o título dela. */
  lockedFrom?: Partial<Record<AttributeKind, string>>
}

export const SpecForm = ({
  productId,
  variantId,
  spec,
  productSpec,
  attributes,
  lockedFrom = {},
}: SpecFormProps) => {
  const queryClient = useQueryClient()
  const [draft, setDraft] = useState<Draft>(() => toDraft(spec))
  // Campos sobrescritos na variante, mesmo que ainda vazios.
  const [open, setOpen] = useState<Set<string>>(
    () => new Set(Object.entries(draft).flatMap(([k, v]) => (v ? [k] : [])))
  )
  const [errors, setErrors] = useState<Record<string, string>>({})
  const prefix = variantId ?? "product"

  const set = (key: string, value: string | null) => {
    setDraft((current) => ({ ...current, [key]: value }))
    setErrors((current) => ({ ...current, [key]: "" }))
  }

  const save = useMutation({
    mutationFn: (fields: Record<string, string | number | null>) =>
      sdk.client.fetch<ProductSpecsResponse>(
        `/admin/products/${productId}/specs`,
        {
          method: "POST",
          body: variantId
            ? { variants: [{ variant_id: variantId, spec: fields }] }
            : { product: fields },
        }
      ),
    onSuccess: (data) => {
      queryClient.setQueryData(specsKey(productId), data)
      toast.success("Dados salvos.")
    },
    onError: (error) => {
      const status = errorStatus(error)
      if (status !== 400) {
        toast.error("Não foi possível salvar. Tente de novo.")
        return
      }
      const fieldErrors: Record<string, string> = {}
      const rest: string[] = []
      for (const { path, message } of parseIssues(error)) {
        const last = path[path.length - 1]?.replace(/_id$/, "")
        // Na variante, o erro do múltiplo vai no campo que ela sobrescreve.
        const multiple =
          variantId && !open.has("min_quantity") && open.has("step_quantity")
            ? "step_quantity"
            : "min_quantity"
        const field = message.startsWith("A quantidade mínima")
          ? multiple
          : last
        if (field && field in draft) {
          fieldErrors[field] = message
        } else {
          rest.push(message)
        }
      }
      setErrors(fieldErrors)
      if (rest.length) {
        toast.error(rest.join(" "))
      }
    },
  })

  const submit = () => {
    const fields: Record<string, string | number | null> = {}
    const invalid: Record<string, string> = {}
    // Os campos que vêm da opção não são enviados: a API os mantém.
    for (const kind of ATTRIBUTE_FIELDS) {
      if (!lockedFrom[kind]) {
        fields[`${kind}_id`] = draft[kind]
      }
    }
    for (const [key] of NUMBER_FIELDS) {
      const value = parseNumber(draft[key] ?? "")
      if (Number.isNaN(value)) {
        invalid[key] = "Informe um número."
      }
      fields[key] = value
    }
    setErrors(invalid)
    if (!Object.keys(invalid).length) {
      save.mutate(fields)
    }
  }

  const inheritedText = (key: AttributeKind | NumberField) => {
    const value = productSpec?.[key] ?? null
    if (value !== null) {
      const text =
        typeof value === "number" ? formatNumber(value) : value.label
      return `${text} · herdado do produto`
    }
    const fallback = defaults[key as NumberField]
    return fallback ? `${fallback} · padrão` : "Não definido no produto"
  }

  const renderField = (
    key: AttributeKind | NumberField,
    label: string,
    control: (id: string) => React.ReactNode
  ) => {
    const id = `${prefix}-${key}`
    const lockedBy = lockedFrom[key as AttributeKind]
    if (lockedBy) {
      return (
        <div key={key} className="flex flex-col gap-y-1">
          <Label size="small" weight="plus">
            {label}
          </Label>
          <Text size="small" className="py-1.5">
            {spec?.[key as AttributeKind]?.label ?? "Não definido"}
          </Text>
          <Text size="xsmall" className="text-ui-fg-muted">
            Vem da opção {lockedBy}
          </Text>
        </div>
      )
    }
    const inherits = !!variantId && !open.has(key)
    return (
      <div key={key} className="flex flex-col gap-y-1">
        <div className="flex items-center justify-between gap-x-2">
          <Label size="small" weight="plus" htmlFor={id}>
            {label}
          </Label>
          {variantId && (
            <Button
              size="small"
              variant="transparent"
              type="button"
              aria-label={`${inherits ? "Sobrescrever" : "Limpar"} ${label}`}
              onClick={() => {
                const next = new Set(open)
                if (inherits) {
                  next.add(key)
                } else {
                  next.delete(key)
                  set(key, null)
                }
                setOpen(next)
              }}
            >
              {inherits ? "Sobrescrever" : "Limpar"}
            </Button>
          )}
        </div>
        {inherits ? (
          <Text size="small" className="text-ui-fg-muted py-1.5">
            {inheritedText(key)}
          </Text>
        ) : (
          control(id)
        )}
        {errors[key] && (
          <Text size="xsmall" className="text-ui-fg-error">
            {errors[key]}
          </Text>
        )}
      </div>
    )
  }

  const options = (kind: AttributeKind) => {
    const list = attributes.filter(
      (value) =>
        value.kind === kind &&
        (value.status === "active" || value.id === draft[kind])
    )
    return list.map((value) => (
      <Select.Item key={value.id} value={value.id}>
        {value.status === "active"
          ? value.label
          : `${value.label} (${ATTRIBUTE_STATUS_LABELS[value.status]})`}
      </Select.Item>
    ))
  }

  return (
    <form
      className="flex flex-col gap-y-4"
      onSubmit={(event) => {
        event.preventDefault()
        submit()
      }}
    >
      {/* Na variante, o rótulo divide a linha com o botão: duas colunas. */}
      <div
        className={clx(
          "grid grid-cols-1 gap-4",
          variantId ? "md:grid-cols-2" : "md:grid-cols-3"
        )}
      >
        {ATTRIBUTE_FIELDS.map((kind) =>
          renderField(kind, ATTRIBUTE_KIND_LABELS[kind], (id) => (
            <Select
              size="small"
              value={draft[kind] ?? NONE}
              onValueChange={(value) =>
                set(kind, value === NONE ? null : value)
              }
            >
              <Select.Trigger id={id}>
                <Select.Value />
              </Select.Trigger>
              <Select.Content>
                <Select.Item value={NONE}>Não definido</Select.Item>
                {options(kind)}
              </Select.Content>
            </Select>
          ))
        )}
        {NUMBER_FIELDS.map(([key, label]) =>
          renderField(key, label, (id) => (
            <Input
              id={id}
              size="small"
              inputMode="decimal"
              value={draft[key] ?? ""}
              aria-invalid={!!errors[key]}
              onChange={(event) => set(key, event.target.value || null)}
            />
          ))
        )}
      </div>
      <div className="flex justify-end">
        <Button size="small" type="submit" isLoading={save.isPending}>
          {variantId ? "Salvar variante" : "Salvar padrão do produto"}
        </Button>
      </div>
    </form>
  )
}
