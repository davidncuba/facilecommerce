import {
  Badge,
  Button,
  Heading,
  Input,
  Select,
  Table,
  Text,
  toast,
  usePrompt,
} from "@medusajs/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import {
  errorStatus,
  formatMoney,
  formatNumber,
  OVERRIDES_KEY,
  parseIssues,
  RECALCULATION_ERROR,
  Tier,
  tierRange,
  TIERS_KEY,
  toastSaveError,
  useTiers,
} from "../lib/api"
import { parseNumber } from "../lib/parse-number"
import { sdk } from "../lib/sdk"

type VariantOverrides = {
  variant_id: string
  overrides: {
    tier_min_quantity: number
    unit_amount: number
    orphaned: boolean
    ineffective: boolean
  }[]
  tier_prices: { min_quantity: number; amount: number }[]
}

type OverrideInput = {
  tier_min_quantity: number
  unit_amount: number | null
}

type Variant = { variant_id: string; title: string }

type FormProps = {
  productId: string
  variantId: string
  variantCount: number
  tiers: Tier[]
  currency: string
  data: VariantOverrides
}

const OverridesForm = ({
  productId,
  variantId,
  variantCount,
  tiers,
  currency,
  data,
}: FormProps) => {
  const queryClient = useQueryClient()
  const prompt = usePrompt()
  const [initial] = useState<Record<number, string>>(() =>
    Object.fromEntries(
      data.overrides.map((o) => [
        o.tier_min_quantity,
        formatNumber(o.unit_amount),
      ])
    )
  )
  const [draft, setDraft] = useState(initial)
  const [errors, setErrors] = useState<Record<number, string>>({})

  const orphans = data.overrides.filter((o) => o.orphaned)
  const dirty = tiers.some(
    (tier) =>
      (draft[tier.min_quantity] ?? "") !== (initial[tier.min_quantity] ?? "")
  )

  /** 409 é o atacado desligado: a seção some, sem aviso de erro. */
  const handleError = (error: unknown) => {
    if (errorStatus(error) === 409) {
      queryClient.invalidateQueries({ queryKey: TIERS_KEY })
      return
    }
    toastSaveError(error, RECALCULATION_ERROR)
  }

  const save = useMutation({
    mutationFn: (overrides: OverrideInput[]) =>
      sdk.client.fetch<VariantOverrides>(
        `/admin/wholesale/overrides/${variantId}`,
        { method: "POST", body: { overrides } }
      ),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: OVERRIDES_KEY })
      toast.success("Preços de atacado salvos.")
    },
    onError: (error, sent) => {
      const fieldErrors: Record<number, string> = {}
      if (errorStatus(error) === 400) {
        for (const { path, message } of parseIssues(error)) {
          const row = path[0] === "overrides" ? sent[Number(path[1])] : null
          if (row) {
            fieldErrors[row.tier_min_quantity] = message
          }
        }
      }
      setErrors(fieldErrors)
      if (!Object.keys(fieldErrors).length) {
        handleError(error)
      }
    },
  })

  const applyToAll = useMutation({
    mutationFn: () =>
      sdk.client.fetch(`/admin/products/${productId}/wholesale/apply-to-all`, {
        method: "POST",
        body: { from_variant_id: variantId },
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: OVERRIDES_KEY })
      toast.success("Preços aplicados a todas as variantes.")
    },
    onError: handleError,
  })

  // Só as faixas existentes: a API recusa valor em faixa órfã.
  const submit = () => {
    const invalid: Record<number, string> = {}
    const overrides = tiers.map((tier) => {
      const unit_amount = parseNumber(draft[tier.min_quantity] ?? "")
      if (Number.isNaN(unit_amount)) {
        invalid[tier.min_quantity] = "Informe um número."
      }
      return { tier_min_quantity: tier.min_quantity, unit_amount }
    })
    setErrors(invalid)
    if (!Object.keys(invalid).length) {
      save.mutate(overrides)
    }
  }

  const confirmApply = async () => {
    const confirmed = await prompt({
      title: "Aplicar a todas as variantes?",
      description:
        "Os preços de atacado próprios das outras variantes deste produto serão substituídos pelos desta variante. Se esta variante não tiver preços próprios, os das outras serão apagados.",
      confirmText: "Substituir",
      cancelText: "Cancelar",
    })
    if (confirmed) {
      applyToAll.mutate()
    }
  }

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
            <Table.HeaderCell>Quantidade</Table.HeaderCell>
            <Table.HeaderCell>Desconto</Table.HeaderCell>
            <Table.HeaderCell>Preço cobrado</Table.HeaderCell>
            <Table.HeaderCell>Preço próprio</Table.HeaderCell>
          </Table.Row>
        </Table.Header>
        <Table.Body>
          {tiers.map((tier) => {
            const min = tier.min_quantity
            const price = data.tier_prices.find((p) => p.min_quantity === min)
            const override = data.overrides.find(
              (o) => o.tier_min_quantity === min
            )
            return (
              <Table.Row key={min}>
                <Table.Cell>{tierRange(tier)}</Table.Cell>
                <Table.Cell>{formatNumber(tier.discount_percent)}%</Table.Cell>
                <Table.Cell>
                  {price ? formatMoney(price.amount, currency) : "—"}
                </Table.Cell>
                <Table.Cell>
                  <div className="flex flex-col gap-y-1 py-1">
                    <Input
                      size="small"
                      inputMode="decimal"
                      aria-label={`Preço próprio da faixa ${tierRange(tier)}`}
                      aria-invalid={!!errors[min]}
                      placeholder="usa o %"
                      value={draft[min] ?? ""}
                      onChange={(event) => {
                        setDraft({ ...draft, [min]: event.target.value })
                        setErrors({ ...errors, [min]: "" })
                      }}
                    />
                    {override?.ineffective && (
                      <Badge size="2xsmall" color="orange">
                        Sem efeito: não fica abaixo do preço base
                      </Badge>
                    )}
                    {errors[min] && (
                      <Text size="xsmall" className="text-ui-fg-error">
                        {errors[min]}
                      </Text>
                    )}
                  </div>
                </Table.Cell>
              </Table.Row>
            )
          })}
        </Table.Body>
      </Table>

      {orphans.length > 0 && (
        <div className="flex flex-col gap-y-2">
          <Text size="small" weight="plus">
            Preços órfãos (a faixa não existe mais e eles são ignorados)
          </Text>
          {orphans.map((orphan) => (
            <div
              key={orphan.tier_min_quantity}
              className="flex items-center gap-x-3"
            >
              <Badge size="2xsmall" color="red">
                Órfã
              </Badge>
              <Text size="small">
                A partir de {orphan.tier_min_quantity}:{" "}
                {formatMoney(orphan.unit_amount, currency)}
              </Text>
              <Button
                size="small"
                variant="secondary"
                type="button"
                disabled={save.isPending}
                onClick={() =>
                  save.mutate([
                    {
                      tier_min_quantity: orphan.tier_min_quantity,
                      unit_amount: null,
                    },
                  ])
                }
              >
                Remover
              </Button>
            </div>
          ))}
        </div>
      )}

      <div className="flex items-center justify-end gap-x-2">
        {variantCount > 1 && (
          <>
            {dirty && (
              <Text size="xsmall" className="text-ui-fg-muted">
                Salve antes de aplicar às outras variantes.
              </Text>
            )}
            <Button
              size="small"
              variant="secondary"
              type="button"
              disabled={dirty || save.isPending}
              isLoading={applyToAll.isPending}
              onClick={confirmApply}
            >
              Aplicar a todas as variantes
            </Button>
          </>
        )}
        <Button size="small" type="submit" isLoading={save.isPending}>
          Salvar atacado
        </Button>
      </div>
    </form>
  )
}

export const WholesaleVariantSection = ({
  productId,
  variants,
}: {
  productId: string
  variants: Variant[]
}) => {
  const { data: config } = useTiers()
  const [selected, setSelected] = useState<string>()
  const variantId =
    variants.find((v) => v.variant_id === selected)?.variant_id ??
    variants[0]?.variant_id

  const { data } = useQuery({
    queryKey: [...OVERRIDES_KEY, "variant", variantId],
    queryFn: () =>
      sdk.client.fetch<VariantOverrides>(
        `/admin/wholesale/overrides/${variantId}`
      ),
    enabled: !!variantId && !!config?.enabled,
  })

  if (!config?.enabled || !variantId) {
    return null
  }

  return (
    <div className="flex flex-col gap-y-4 px-6 py-4">
      <div className="flex items-center justify-between gap-x-4">
        <Heading level="h3">Atacado da variante</Heading>
        <div className="w-64">
          <Select size="small" value={variantId} onValueChange={setSelected}>
            <Select.Trigger aria-label="Variante do atacado">
              <Select.Value />
            </Select.Trigger>
            <Select.Content>
              {variants.map((variant) => (
                <Select.Item
                  key={variant.variant_id}
                  value={variant.variant_id}
                >
                  {variant.title}
                </Select.Item>
              ))}
            </Select.Content>
          </Select>
        </div>
      </div>
      {!config.tiers.length && (
        <Text size="small" className="text-ui-fg-subtle">
          Nenhuma faixa cadastrada. Cadastre as faixas na página Atacado.
        </Text>
      )}
      {data && (config.tiers.length > 0 || data.overrides.length > 0) && (
        <OverridesForm
          key={JSON.stringify([data, config.tiers])}
          productId={productId}
          variantId={variantId}
          variantCount={variants.length}
          tiers={config.tiers}
          currency={config.currency_code}
          data={data}
        />
      )}
    </div>
  )
}
