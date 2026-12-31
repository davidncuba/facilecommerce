import { defineWidgetConfig } from "@medusajs/admin-sdk"
import type {
  AdminProduct,
  DetailWidgetProps,
} from "@medusajs/framework/types"
import { Badge, Button, Container, Heading, Text } from "@medusajs/ui"
import { useQuery } from "@tanstack/react-query"
import { useState } from "react"
import {
  ProductSpecsResponse,
  ShippingData,
  SpecForm,
} from "../components/spec-form"
import { WholesaleVariantSection } from "../components/wholesale-variant-section"
import {
  AttributeKind,
  useAttributeValues,
  useProductAttributeOptions,
} from "../lib/api"
import { productSpecsQueryOptions } from "../lib/queries"
import { sdk } from "../lib/sdk"

const ProductSpecsWidget = ({ data }: DetailWidgetProps<AdminProduct>) => {
  const specs = useQuery(
    productSpecsQueryOptions(data.id, () =>
      sdk.client.fetch<ProductSpecsResponse>(
        `/admin/products/${data.id}/specs`
      )
    )
  )
  const attributes = useAttributeValues()
  // Sem a resposta, nenhum campo trava: a gravação recusa o que vem da opção.
  const attributeOptions = useProductAttributeOptions(data.id)
  const [expanded, setExpanded] = useState<Set<string>>(new Set())

  const toggle = (id: string) => {
    const next = new Set(expanded)
    if (!next.delete(id)) {
      next.add(id)
    }
    setExpanded(next)
  }

  const loaded = specs.data && attributes.data

  /** Campos da variante que vêm de uma opção Cor/Visor, com o título dela. */
  const lockedFrom = (variantId: string) => {
    const result = attributeOptions.data
    const locked: Partial<Record<AttributeKind, string>> = {}
    for (const kind of result?.locked_variants[variantId] ?? []) {
      const option = result?.options.find((o) => o.kind === kind)
      if (option) {
        locked[kind] = option.title
      }
    }
    return locked
  }

  return (
    <Container className="divide-y p-0">
      <div className="px-6 py-4">
        <Heading level="h2">Dados técnicos e venda</Heading>
      </div>
      {!loaded && (
        <Text size="small" className="text-ui-fg-subtle px-6 py-4">
          {specs.isError || attributes.isError
            ? "Não foi possível carregar os dados técnicos."
            : "Carregando..."}
        </Text>
      )}
      {loaded && (
        <>
          <div className="flex flex-col gap-y-4 px-6 py-4">
            <Heading level="h3">Padrão do produto</Heading>
            <SpecForm
              key={JSON.stringify(specs.data.product)}
              productId={data.id}
              spec={specs.data.product}
              productSpec={null}
              attributes={attributes.data.attribute_values}
            />
          </div>
          {specs.data.variants.map((variant) => {
            const open = expanded.has(variant.variant_id)
            const own = Object.values(variant.spec ?? {}).filter(
              (value) => value !== null
            ).length
            return (
              <div
                key={variant.variant_id}
                className="flex flex-col gap-y-4 px-6 py-4"
              >
                <div className="flex items-center justify-between gap-x-4">
                  <div className="flex items-center gap-x-3">
                    <Text size="small" weight="plus">
                      Variante: {variant.title}
                    </Text>
                    <Badge size="2xsmall" color={own ? "blue" : "grey"}>
                      {own
                        ? `${own} campo(s) próprio(s)`
                        : "herda do produto"}
                    </Badge>
                  </div>
                  <Button
                    size="small"
                    variant="secondary"
                    type="button"
                    aria-expanded={open}
                    onClick={() => toggle(variant.variant_id)}
                  >
                    {open ? "Fechar" : "Editar"}
                  </Button>
                </div>
                <ShippingData
                  shipping={variant.shipping}
                  computedWeight={variant.computed_weight_g}
                />
                {open && (
                  <SpecForm
                    key={JSON.stringify(variant.spec)}
                    productId={data.id}
                    variantId={variant.variant_id}
                    spec={variant.spec}
                    productSpec={specs.data.product}
                    attributes={attributes.data.attribute_values}
                    lockedFrom={lockedFrom(variant.variant_id)}
                  />
                )}
              </div>
            )
          })}
          <WholesaleVariantSection
            productId={data.id}
            variants={specs.data.variants}
          />
        </>
      )}
    </Container>
  )
}

export const config = defineWidgetConfig({
  zone: "product.details.after",
})

export default ProductSpecsWidget
