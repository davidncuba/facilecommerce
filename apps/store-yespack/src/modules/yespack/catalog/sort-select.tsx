"use client"

import { useRouter } from "next/navigation"

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@facilecommerce/ui/components/select"
import {
  CATALOG_ORDERS,
  catalogHref,
  type CatalogFilters,
  type CatalogOrder,
} from "@lib/yespack/search/params"

const ORDER_LABELS: Record<CatalogOrder, string> = {
  relevancia: "Relevância",
  "menor-preco": "Menor preço",
  "maior-preco": "Maior preço",
  novidades: "Novidades",
}

const isOrder = (value: string): value is CatalogOrder =>
  (CATALOG_ORDERS as readonly string[]).includes(value)

/** A ordem do catálogo; Relevância só existe com texto de busca. */
export default function SortSelect({
  basePath,
  filters,
}: {
  basePath: string
  filters: CatalogFilters
}) {
  const router = useRouter()
  const orders = CATALOG_ORDERS.filter(
    (order) => order !== "relevancia" || filters.q
  )

  return (
    <Select
      value={filters.ordem}
      onValueChange={(value) => {
        if (isOrder(value) && value !== filters.ordem) {
          router.push(catalogHref(basePath, filters, { ordem: value }), {
            scroll: false,
          })
        }
      }}
    >
      <SelectTrigger aria-label="Ordenar por" size="sm" className="min-w-40">
        <SelectValue />
      </SelectTrigger>
      <SelectContent position="popper" align="end">
        {orders.map((order) => (
          <SelectItem key={order} value={order}>
            {ORDER_LABELS[order]}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
