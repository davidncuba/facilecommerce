import { defineWidgetConfig } from "@medusajs/admin-sdk"
import type {
  AdminProduct,
  DetailWidgetProps,
} from "@medusajs/framework/types"
import {
  Badge,
  Button,
  Container,
  Heading,
  Select,
  Text,
  toast,
} from "@medusajs/ui"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { specsKey } from "../components/spec-form"
import {
  attributeOptionsKey,
  errorStatus,
  OptionAttributeKind,
  parseIssues,
  ProductAttributeOptions,
  useProductAttributeOptions,
} from "../lib/api"
import { alsoChangesIn } from "../lib/also-changes-in"
import { sdk } from "../lib/sdk"

type InvalidValueProps = {
  productId: string
  optionTitle: string
  value: { id: string; value: string; other_products: { title: string }[] }
  choices: { id: string; label: string }[]
}

/** Valor fora da lista: aviso e troca por um rótulo ativo. */
const InvalidValue = ({
  productId,
  optionTitle,
  value,
  choices,
}: InvalidValueProps) => {
  const queryClient = useQueryClient()
  const [label, setLabel] = useState<string>("")
  const warning = alsoChangesIn(value.other_products)

  const swap = useMutation({
    mutationFn: () =>
      sdk.client.fetch<ProductAttributeOptions>(
        `/admin/products/${productId}/attribute-options`,
        { method: "POST", body: { value_id: value.id, label } }
      ),
    onSuccess: async (data) => {
      queryClient.setQueryData(attributeOptionsKey(productId), data)
      // A troca copia o Atributo para a ficha das variantes, e a seção de
      // opções do próprio admin (chaves `["product", ...]`) mostra o valor.
      await queryClient.invalidateQueries({ queryKey: specsKey(productId) })
      await queryClient.invalidateQueries({ queryKey: ["product"] })
      toast.success("Valor trocado.")
    },
    onError: (error) => {
      const status = errorStatus(error)
      toast.error(
        !status || status >= 500
          ? "Não foi possível trocar. Tente de novo."
          : parseIssues(error)
              .map((issue) => issue.message)
              .join(" ")
      )
    },
  })

  return (
    <div className="flex flex-col gap-y-2 py-2 md:flex-row md:items-center md:justify-between md:gap-x-4">
      <div className="flex flex-col gap-y-1">
        <div className="flex items-center gap-x-2">
          <Text size="small" weight="plus">
            {value.value}
          </Text>
          <Badge size="2xsmall" color="orange">
            Fora da lista de Atributos
          </Badge>
        </div>
        {warning && (
          <Text size="xsmall" className="text-ui-fg-subtle">
            {warning}
          </Text>
        )}
      </div>
      <form
        className="flex items-center gap-x-2"
        onSubmit={(event) => {
          event.preventDefault()
          swap.mutate()
        }}
      >
        <div className="w-48">
          <Select size="small" value={label} onValueChange={setLabel}>
            <Select.Trigger
              aria-label={`Novo valor de ${optionTitle} para ${value.value}`}
            >
              <Select.Value placeholder="Escolha da lista" />
            </Select.Trigger>
            <Select.Content>
              {choices.map((choice) => (
                <Select.Item key={choice.id} value={choice.label}>
                  {choice.label}
                </Select.Item>
              ))}
            </Select.Content>
          </Select>
        </div>
        <Button
          size="small"
          variant="secondary"
          type="submit"
          disabled={!label}
          isLoading={swap.isPending}
        >
          Trocar
        </Button>
      </form>
    </div>
  )
}

const KIND_HINT: Record<OptionAttributeKind, string> = {
  color: "Segue a lista de cores em Atributos.",
  window_type: "Segue a lista de visores em Atributos.",
}

const ProductAttributeOptionsWidget = ({
  data,
}: DetailWidgetProps<AdminProduct>) => {
  const { data: result, isError } = useProductAttributeOptions(data.id)

  // Sem opção Cor/Visor no produto, o widget não aparece.
  if (result && !result.options.length) {
    return null
  }

  return (
    <Container className="divide-y p-0">
      <div className="px-6 py-4">
        <Heading level="h2">Opções de Atributo</Heading>
      </div>
      {!result && (
        <Text size="small" className="text-ui-fg-subtle px-6 py-4">
          {isError
            ? "Não foi possível carregar as opções."
            : "Carregando..."}
        </Text>
      )}
      {result?.options.map((option) => (
        <div key={option.option_id} className="flex flex-col gap-y-1 px-6 py-4">
          <Text size="small" weight="plus">
            {option.title}
          </Text>
          <Text size="xsmall" className="text-ui-fg-subtle">
            {KIND_HINT[option.kind]}
          </Text>
          <div className="flex flex-col divide-y">
            {option.values.map((value) =>
              value.valid ? (
                <Text key={value.id} size="small" className="py-2">
                  {value.value}
                </Text>
              ) : (
                <InvalidValue
                  key={value.id}
                  productId={data.id}
                  optionTitle={option.title}
                  value={value}
                  choices={result.choices[option.kind]}
                />
              )
            )}
          </div>
        </div>
      ))}
    </Container>
  )
}

export const config = defineWidgetConfig({
  zone: "product.details.after",
})

export default ProductAttributeOptionsWidget
