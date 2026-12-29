import type {
  IProductModuleService,
  MedusaContainer,
} from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  MedusaError,
  Modules,
} from "@medusajs/framework/utils"
import { StepResponse } from "@medusajs/framework/workflows-sdk"
import {
  createProductOptionsWorkflow,
  createProductsWorkflow,
  updateProductOptionsWorkflow,
} from "@medusajs/medusa/core-flows"
import {
  checkAttributeOptions,
  loadOptionsWithValues,
  OptionWithValues as Option,
} from "../../lib/product-specs/load"

// Cada hook de workflow aceita um único handler: validações futuras destes
// workflows entram neste arquivo. As rotas que não passam por eles
// (`/admin/product-options/:id/values/:value_id` e
// `/admin/products/:id/options/batch`) são conferidas em `api/middlewares.ts`.
//
// A alteração de produto (`updateProductsWorkflow`) não tem hook aqui: ele só
// recebe os produtos gravados, e recusaria qualquer edição de um produto com
// valor antigo fora da lista. `api/middlewares.ts` confere só as opções que o
// pedido liga (`option_ids`).

type Rename = { id: string; value: string }

/**
 * Recusa um valor de opção Cor/Visor fora da lista de Atributos ativos e troca
 * os que só diferem do rótulo pelo rótulo. Devolve os valores anteriores das
 * trocas, para a compensação.
 */
async function enforce(container: MedusaContainer, options: Option[]) {
  const result = await checkAttributeOptions(container, options)
  if ("message" in result) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, result.message)
  }
  const previous = await rename(container, options, result.renames)
  return new StepResponse(undefined, previous)
}

async function rename(
  container: MedusaContainer,
  options: Option[],
  renames: Rename[]
): Promise<Rename[]> {
  const before = new Map(
    options.flatMap((option) => option.values.map((v) => [v.id, v.value]))
  )
  const service = container.resolve<IProductModuleService>(Modules.PRODUCT)
  for (const { id, value } of renames) {
    await service.updateProductOptionValues(id, { value })
  }
  return renames.map(({ id }) => ({ id, value: before.get(id)! }))
}

async function undoRenames(
  previous: Rename[] | undefined,
  { container }: { container: MedusaContainer }
) {
  if (previous?.length) {
    await rename(container, [], previous)
  }
}

/** Opções dos produtos, só com os valores que cada produto usa. */
const loadProductOptions = async (container: MedusaContainer, ids: string[]) => {
  if (!ids.length) {
    return []
  }
  const { data } = await container.resolve(ContainerRegistrationKeys.QUERY).graph({
    entity: "product",
    fields: ["options.id", "options.title", "options.values.id", "options.values.value"],
    filters: { id: ids },
  })
  const byId = new Map<string, Option>()
  for (const product of data) {
    for (const option of (product.options ?? []) as Option[]) {
      const known = byId.get(option.id)
      const values = new Map(
        [...(known?.values ?? []), ...(option.values ?? [])].map((v) => [v.id, v])
      )
      byId.set(option.id, { ...option, values: [...values.values()] })
    }
  }
  return [...byId.values()]
}

const idsOf = (items: { id: string }[] | { id: string } | undefined) =>
  (Array.isArray(items) ? items : items ? [items] : []).map((item) => item.id)

createProductOptionsWorkflow.hooks.productOptionsCreated(
  async ({ product_options }, { container }) =>
    enforce(container, await loadOptionsWithValues(container, idsOf(product_options))),
  undoRenames
)

updateProductOptionsWorkflow.hooks.productOptionsUpdated(
  async ({ product_options }, { container }) =>
    enforce(container, await loadOptionsWithValues(container, idsOf(product_options))),
  undoRenames
)

createProductsWorkflow.hooks.productsCreated(
  async ({ products }, { container }) =>
    enforce(container, await loadProductOptions(container, idsOf(products))),
  undoRenames
)
