import type { MedusaContainer } from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  MedusaError,
  ProductStatus,
} from "@medusajs/framework/utils"
import {
  createCollectionsWorkflow,
  createInventoryLevelsWorkflow,
  createProductCategoriesWorkflow,
  createProductsWorkflow,
  linkProductsToSalesChannelWorkflow,
  updateProductsWorkflow,
  updateProductVariantsWorkflow,
} from "@medusajs/medusa/core-flows"
import { PRODUCT_SPECS_MODULE } from "../../modules/product-specs"
import ProductSpecsModuleService from "../../modules/product-specs/service"
import { slugifyAttribute } from "../../modules/product-specs/validation"
import { WHOLESALE_MODULE } from "../../modules/wholesale"
import WholesaleModuleService from "../../modules/wholesale/service"
import { createAttributeValueWorkflow } from "../../workflows/product-specs/attribute-values"
import { upsertProductSpecsWorkflow } from "../../workflows/product-specs/upsert-product-specs"
import { recalculateWholesalePricesWorkflow } from "../../workflows/wholesale/recalculate-wholesale-prices"
import { saveWholesaleTiersWorkflow } from "../../workflows/wholesale/save-tiers"
import { loadProductWithSpecs } from "../product-specs/load"
import type { StoreProfile } from "../store-profile"

/** Valores fictícios das listas de material, cor e visor. */
const DEMO_ATTRIBUTES = {
  cardboard: { kind: "material", label: "Papel cartão [FICTÍCIO]" },
  kraft: { kind: "material", label: "Kraft [FICTÍCIO]" },
  white: { kind: "color", label: "Branca [FICTÍCIO]" },
  noWindow: { kind: "window_type", label: "Sem visor [FICTÍCIO]" },
} as const

type ShippingMeasures = {
  weight: number
  length: number
  width: number
  height: number
}

type DemoProduct = {
  handle: string
  title: string
  sku: string
  /** Valor decimal na moeda do perfil (Medusa guarda preços como estão, sem centavos). */
  price: number
  material: "cardboard" | "kraft"
  /** Caixa montada, em cm: comprimento, largura e altura. */
  assembled: [number, number, number]
  /**
   * Medidas nativas de expedição, da caixa desmontada: peso por unidade em g,
   * folha aberta (comprimento × largura) e espessura (`height`) em cm.
   */
  shipping: ShippingMeasures
  /** Medidas que o seed gravava antes (caixa montada); são trocadas. */
  legacyShipping: ShippingMeasures
  /** Handles em `DEMO_CATEGORIES`. */
  categories: string[]
  /** Gramatura que a variante sobrescreve sobre a do produto. */
  variantGrammage?: number
}

/** Produtos de demonstração, sempre marcados como fictícios no título. */
export const DEMO_PRODUCTS: readonly DemoProduct[] = [
  {
    handle: "ficticio-caixa-8x8x3",
    title: "[FICTÍCIO] Caixa 8×8×3 cm",
    sku: "FICT-0808-03",
    price: 1.2,
    material: "cardboard",
    assembled: [8, 8, 3],
    shipping: { weight: 12, length: 20, width: 20, height: 0.04 },
    legacyShipping: { weight: 20, length: 9, width: 9, height: 4 },
    categories: ["docinhos"],
  },
  {
    handle: "ficticio-caixa-15x12x4",
    title: "[FICTÍCIO] Caixa 15×12×4 cm",
    sku: "FICT-1512-04",
    price: 2.5,
    material: "cardboard",
    assembled: [15, 12, 4],
    shipping: { weight: 27, length: 32, width: 28, height: 0.04 },
    legacyShipping: { weight: 45, length: 16, width: 13, height: 5 },
    categories: ["ovo-de-colher", "caixas-para-presente"],
  },
  {
    handle: "ficticio-caixa-19x15x6",
    title: "[FICTÍCIO] Caixa 19×15×6 cm",
    sku: "FICT-1915-06",
    price: 3.9,
    material: "kraft",
    assembled: [19, 15, 6],
    shipping: { weight: 53, length: 42, width: 36, height: 0.05 },
    legacyShipping: { weight: 80, length: 20, width: 16, height: 7 },
    categories: ["caixas-para-presente", "com-visor"],
    variantGrammage: 350,
  },
]

/** Categorias de demonstração; a posição na lista é o `rank`. */
const DEMO_CATEGORIES = [
  { handle: "docinhos", name: "Docinhos [FICTÍCIO]" },
  { handle: "ovo-de-colher", name: "Ovo de colher [FICTÍCIO]" },
  { handle: "caixas-para-presente", name: "Caixas para presente [FICTÍCIO]" },
  { handle: "brownies-e-bombons", name: "Brownies e bombons [FICTÍCIO]" },
  { handle: "flores-e-cachepos", name: "Flores e cachepôs [FICTÍCIO]" },
  { handle: "com-visor", name: "Com visor [FICTÍCIO]" },
]

/** Coleção com os produtos de destaque da home. */
const DEMO_COLLECTION = { handle: "destaque", title: "Destaque [FICTÍCIO]" }

/** Regras de venda comuns aos três produtos. */
const DEMO_SPEC = {
  grammage_gsm: 300,
  min_quantity: 10,
  step_quantity: 5,
  production_days: 3,
}

/** Faixas padrão de demonstração: não são valores reais de atacado. */
const DEMO_TIERS = [
  { min_quantity: 50, max_quantity: 199, discount_percent: 10 },
  { min_quantity: 200, max_quantity: null, discount_percent: 18 },
]

const DEMO_STOCK = 1000
const OPTION_TITLE = "Modelo"
const OPTION_VALUE = "Padrão"

type AttributeKey = keyof typeof DEMO_ATTRIBUTES

/** Cria os valores das listas que faltarem e devolve os ids. */
async function ensureDemoAttributes(
  container: MedusaContainer
): Promise<Record<AttributeKey, string>> {
  const service =
    container.resolve<ProductSpecsModuleService>(PRODUCT_SPECS_MODULE)
  const ids = {} as Record<AttributeKey, string>
  for (const [key, { kind, label }] of Object.entries(DEMO_ATTRIBUTES)) {
    const [existing] = await service.listAttributeValues({
      kind,
      slug: slugifyAttribute(label),
    })
    ids[key as AttributeKey] =
      existing?.id ??
      (
        await createAttributeValueWorkflow(container).run({
          input: { kind, label },
        })
      ).result.id
  }
  return ids
}

/**
 * Completa especificações e medidas de expedição dos produtos de demonstração,
 * inclusive dos criados antes delas existirem. Só grava o que falta ou o que
 * ainda está como o seed antigo deixou: o que foi editado no admin fica como
 * está.
 */
async function ensureDemoSpecs(
  container: MedusaContainer,
  products: { id: string; handle: string }[]
) {
  const attributes = await ensureDemoAttributes(container)

  for (const demo of DEMO_PRODUCTS) {
    const found = products.find((p) => p.handle === demo.handle)
    if (!found) {
      continue
    }
    const product = await loadProductWithSpecs(container, found.id)

    // Os produtos de demonstração nascem com uma única variante.
    const [variant] = product.variants
    if (!variant) {
      continue
    }

    const [length, width, height] = demo.assembled
    const productSpec = product.product_spec
      ? undefined
      : {
          ...DEMO_SPEC,
          material_id: attributes[demo.material],
          color_id: attributes.white,
          window_type_id: attributes.noWindow,
          assembled_length_cm: length,
          assembled_width_cm: width,
          assembled_height_cm: height,
        }
    const variantSpecs =
      demo.variantGrammage && !variant.variant_spec
        ? [
            {
              variant_id: variant.id as string,
              spec: { grammage_gsm: demo.variantGrammage },
            },
          ]
        : []
    if (productSpec || variantSpecs.length) {
      await upsertProductSpecsWorkflow(container).run({
        input: {
          product_id: found.id,
          product: productSpec,
          variants: variantSpecs,
        },
      })
    }

    const unmeasured = [
      variant.weight,
      variant.length,
      variant.width,
      variant.height,
    ].every((value) => value === null || value === undefined)
    const legacy = Object.entries(demo.legacyShipping).every(
      ([key, value]) => Number(variant[key]) === value
    )
    if (unmeasured || legacy) {
      await updateProductVariantsWorkflow(container).run({
        input: {
          product_variants: [{ id: variant.id, ...demo.shipping }],
        },
      })
    }
  }
}

/**
 * Cria as categorias e a coleção que faltarem (pelo `handle`) e vincula os
 * produtos de demonstração. Só vincula o produto que não tem nenhuma categoria
 * ou coleção: o que foi escolhido no admin fica como está.
 */
async function ensureDemoMerchandising(
  container: MedusaContainer,
  products: { id: string; handle: string }[]
) {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)

  const { data: categories } = await query.graph({
    entity: "product_category",
    fields: ["id", "handle"],
    filters: { handle: DEMO_CATEGORIES.map((c) => c.handle) },
  })
  const categoryIds = new Map(categories.map((c) => [c.handle, c.id]))
  const missing = DEMO_CATEGORIES.map((category, rank) => ({
    ...category,
    rank,
    is_active: true,
    is_internal: false,
  })).filter((category) => !categoryIds.has(category.handle))
  if (missing.length) {
    const { result } = await createProductCategoriesWorkflow(container).run({
      input: { product_categories: missing },
    })
    for (const category of result) {
      categoryIds.set(category.handle, category.id)
    }
  }

  const {
    data: [existing],
  } = await query.graph({
    entity: "product_collection",
    fields: ["id"],
    filters: { handle: DEMO_COLLECTION.handle },
  })
  const collectionId =
    existing?.id ??
    (
      await createCollectionsWorkflow(container).run({
        input: { collections: [DEMO_COLLECTION] },
      })
    ).result[0].id

  const { data: current } = await query.graph({
    entity: "product",
    fields: ["id", "handle", "collection_id", "categories.id"],
    filters: { id: products.map((p) => p.id) },
  })
  const updates = current.flatMap((product) => {
    const demo = DEMO_PRODUCTS.find((p) => p.handle === product.handle)
    if (!demo) {
      return []
    }
    const update = {
      ...(product.categories?.length
        ? {}
        : { category_ids: demo.categories.map((h) => categoryIds.get(h)!) }),
      ...(product.collection_id ? {} : { collection_id: collectionId }),
    }
    return Object.keys(update).length ? [{ id: product.id, ...update }] : []
  })
  if (updates.length) {
    await updateProductsWorkflow(container).run({
      input: { products: updates },
    })
  }
}

/**
 * Cria as faixas de demonstração quando a loja não tem nenhuma e recalcula os
 * preços das variantes de demonstração.
 */
async function ensureDemoWholesale(
  container: MedusaContainer,
  profile: StoreProfile,
  variantIds: string[]
) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const service = container.resolve<WholesaleModuleService>(WHOLESALE_MODULE)
  if (
    profile.features.wholesale &&
    !(await service.listWholesaleTiers({}, { take: 1 })).length
  ) {
    await saveWholesaleTiersWorkflow(container).run({
      input: { tiers: DEMO_TIERS },
    })
    logger.info("Faixas de atacado [FICTÍCIO] — substitua no admin.")
  }
  await recalculateWholesalePricesWorkflow(container).run({
    input: { variant_ids: variantIds },
  })
}

/**
 * Cria os produtos fictícios publicados no canal do perfil, com estoque no
 * local do perfil, com dados técnicos, medidas de expedição, categorias, coleção
 * de destaque e faixas de atacado de demonstração. Idempotente pelo `handle`;
 * reruns recriam o que faltar (estoque, vínculo de canal, especificações,
 * categorias, coleção, faixas). Requer `seedStore` antes.
 */
export async function seedDemoCatalog(
  container: MedusaContainer,
  profile: StoreProfile
): Promise<{ created: number; skipped: number }> {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const query = container.resolve(ContainerRegistrationKeys.QUERY)

  const {
    data: [salesChannel],
  } = await query.graph({
    entity: "sales_channel",
    fields: ["id"],
    filters: { name: profile.salesChannel.name },
  })
  const {
    data: [stockLocation],
  } = await query.graph({
    entity: "stock_location",
    fields: ["id"],
    filters: { name: profile.stockLocation.name },
  })
  if (!salesChannel || !stockLocation) {
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      `Canal "${profile.salesChannel.name}" ou local "${profile.stockLocation.name}" não encontrado. Rode seedStore antes do catálogo.`
    )
  }

  // O perfil padrão de frete vem de uma migration-script do core; pode faltar
  // em bancos sem scripts (ex.: testes de integração).
  const {
    data: [shippingProfile],
  } = await query.graph({ entity: "shipping_profile", fields: ["id"] })

  const handles = DEMO_PRODUCTS.map((p) => p.handle)
  const { data: existing } = await query.graph({
    entity: "product",
    fields: ["handle"],
    filters: { handle: handles },
  })
  const taken = new Set(existing.map((p) => p.handle))
  const missing = DEMO_PRODUCTS.filter((p) => !taken.has(p.handle))
  const skipped = DEMO_PRODUCTS.length - missing.length

  if (missing.length) {
    await createProductsWorkflow(container).run({
      input: {
        products: missing.map((p) => ({
          title: p.title,
          handle: p.handle,
          description: "Produto fictício para demonstração. Não está à venda.",
          status: ProductStatus.PUBLISHED,
          ...(shippingProfile ? { shipping_profile_id: shippingProfile.id } : {}),
          sales_channels: [{ id: salesChannel.id }],
          options: [{ title: OPTION_TITLE, values: [OPTION_VALUE] }],
          variants: [
            {
              title: OPTION_VALUE,
              sku: p.sku,
              manage_inventory: true,
              ...p.shipping,
              options: { [OPTION_TITLE]: OPTION_VALUE },
              prices: [{ amount: p.price, currency_code: profile.currency }],
            },
          ],
        })),
      },
    })
  }

  // Reparo: criar produtos e estoque são workflows separados, então uma
  // execução interrompida pode deixar produto sem estoque no local ou sem
  // vínculo com o canal. Toda execução confere e completa o que faltar.
  const { data: products } = await query.graph({
    entity: "product",
    fields: [
      "id",
      "handle",
      "sales_channels.id",
      "variants.id",
      "variants.inventory_items.inventory_item_id",
    ],
    filters: { handle: handles },
  })

  const unlinked = products
    .filter((p) => {
      const channels: ({ id: string } | null)[] = p.sales_channels ?? []
      return !channels.some((c) => c?.id === salesChannel.id)
    })
    .map((p) => p.id)
  if (unlinked.length) {
    await linkProductsToSalesChannelWorkflow(container).run({
      input: { id: salesChannel.id, add: unlinked },
    })
    logger.info(`Catálogo fictício: ${unlinked.length} produto(s) religado(s) ao canal.`)
  }

  type VariantRow = { inventory_items?: ({ inventory_item_id: string } | null)[] | null } | null
  const inventoryItemIds = products.flatMap((product) => {
    const variants: VariantRow[] = product.variants ?? []
    return variants.flatMap((variant) =>
      (variant?.inventory_items ?? []).flatMap((item) => (item ? [item.inventory_item_id] : []))
    )
  })
  const { data: levels } = inventoryItemIds.length
    ? await query.graph({
        entity: "inventory_level",
        fields: ["inventory_item_id"],
        filters: { inventory_item_id: inventoryItemIds, location_id: stockLocation.id },
      })
    : { data: [] }
  const stocked = new Set(levels.map((level) => level.inventory_item_id))
  const unstocked = inventoryItemIds.filter((id) => !stocked.has(id))
  if (unstocked.length) {
    await createInventoryLevelsWorkflow(container).run({
      input: {
        inventory_levels: unstocked.map((inventory_item_id) => ({
          inventory_item_id,
          location_id: stockLocation.id,
          stocked_quantity: DEMO_STOCK,
        })),
      },
    })
    if (!missing.length) {
      logger.info(`Catálogo fictício: estoque recriado para ${unstocked.length} item(ns).`)
    }
  }

  await ensureDemoSpecs(container, products)
  await ensureDemoMerchandising(container, products)
  await ensureDemoWholesale(
    container,
    profile,
    products.flatMap((product) => product.variants.map((variant: { id: string }) => variant.id))
  )

  logger.info(`Catálogo fictício: ${missing.length} criado(s), ${skipped} já existente(s).`)
  return { created: missing.length, skipped }
}
