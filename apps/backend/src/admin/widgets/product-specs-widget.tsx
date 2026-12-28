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
  SpecForm,
  specsKey,
} from "../components/spec-form"
import { WholesaleVariantSection } from "../components/wholesale-variant-section"
import { useAttributeValues } from "../lib/api"
import { sdk } from "../lib/sdk"

const ProductSpecsWidget = ({ data }: DetailWidgetProps<AdminProduct>) => {
  const specs = useQuery({
    queryKey: specsKey(data.id),
    queryFn: () =>
      sdk.client.fetch<ProductSpecsResponse>(
        `/admin/products/${data.id}/specs`
      ),
  })
  const attributes = useAttributeValues()
  const [expanded, setExpanded] = useState<Set<string>>(new Set())

  const toggle = (id: string) => {
    const next = new Set(expanded)
    if (!next.delete(id)) {
      next.add(id)
    }
    setExpanded(next)
  }

  const loaded = specs.data && attributes.data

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
                {open && (
                  <SpecForm
                    key={JSON.stringify(variant.spec)}
                    productId={data.id}
                    variantId={variant.variant_id}
                    spec={variant.spec}
                    productSpec={specs.data.product}
                    attributes={attributes.data.attribute_values}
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
