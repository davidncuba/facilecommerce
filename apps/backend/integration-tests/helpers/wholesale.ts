import {
  ContainerRegistrationKeys,
  generateJwtToken,
  Modules,
  ProductStatus,
} from "@medusajs/framework/utils"
import type { MedusaContainer } from "@medusajs/framework/types"
import { createProductsWorkflow } from "@medusajs/medusa/core-flows"
import { TestEventUtils } from "@medusajs/test-utils"
import { seedStore } from "../../src/lib/seed/seed-store"
import { upsertProductSpecsWorkflow } from "../../src/workflows/product-specs/upsert-product-specs"
import type { StoreProfile } from "../../src/lib/store-profile"

export const TIERS = [
  { min_quantity: 50, max_quantity: 199, discount_percent: 10 },
  { min_quantity: 200, max_quantity: null, discount_percent: 18 },
]

type Api = {
  get: (url: string, config?: unknown) => Promise<any>
  post: (url: string, body?: unknown, config?: unknown) => Promise<any>
}

/** Loja semeada, admin autenticado e uma variante com preço base em BRL. */
export async function setupWholesaleFixture(
  container: MedusaContainer,
  profile: StoreProfile,
  baseAmount = 2.5
) {
  const seeded = await seedStore(container, profile)
  const user = await container
    .resolve(Modules.USER)
    .createUsers({ email: "admin@example.com" })
  const token = generateJwtToken(
    { actor_id: user.id, actor_type: "user" },
    { secret: process.env.JWT_SECRET, expiresIn: "1d" }
  )

  const [product] = await createPricedProducts(container, profile, seeded.salesChannelId, [
    baseAmount,
  ])
  await upsertProductSpecsWorkflow(container).run({
    input: { product_id: product.id, product: { production_days: 3 } },
  })

  return {
    salesChannelId: seeded.salesChannelId,
    regionId: seeded.regionId,
    productId: product.id,
    variantId: product.variants[0].id,
    admin: { headers: { authorization: `Bearer ${token}` } },
    store: { headers: { "x-publishable-api-key": seeded.publishableKey } },
  }
}

let productNumber = 0

/**
 * Cria um produto de uma variante por preço base e espera o recálculo que
 * `product-variant.created` dispara, para ele não correr junto com o teste.
 */
export async function createPricedProducts(
  container: MedusaContainer,
  profile: StoreProfile,
  salesChannelId: string,
  baseAmounts: number[]
) {
  const subscribersDone = TestEventUtils.waitSubscribersExecution(
    "product-variant.created",
    container.resolve(Modules.EVENT_BUS),
    { triggerCount: baseAmounts.length }
  )
  const { result } = await createProductsWorkflow(container).run({
    input: {
      products: baseAmounts.map((amount) => ({
        title: `[FICTÍCIO] Caixa atacado ${++productNumber}`,
        status: ProductStatus.PUBLISHED,
        options: [{ title: "Tamanho", values: ["P"] }],
        sales_channels: [{ id: salesChannelId }],
        variants: [
          {
            title: "P",
            manage_inventory: false,
            // Dados de envio da folha (g e cm), para o frete poder ser cotado.
            weight: 12,
            length: 20,
            width: 20,
            height: 0.04,
            options: { Tamanho: "P" },
            prices: [{ currency_code: profile.currency, amount }],
          },
        ],
      })),
    },
  })
  await subscribersDone
  return result
}

/** Preços da variante fora de price list. */
export async function variantPrices(container: MedusaContainer, variantId: string) {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const {
    data: [variant],
  } = await query.graph({
    entity: "product_variant",
    fields: ["price_set.id"],
    filters: { id: variantId },
  })
  const prices = await container.resolve(Modules.PRICING).listPrices(
    { price_set_id: [variant.price_set!.id], price_list_id: null } as any,
    { take: null }
  )
  return { priceSetId: variant.price_set!.id as string, prices }
}

export const tierPrices = async (container: MedusaContainer, variantId: string) =>
  (await variantPrices(container, variantId)).prices
    .filter((p: any) => p.min_quantity !== null && Number(p.min_quantity) > 1)
    .map((p: any) => ({
      min_quantity: Number(p.min_quantity),
      max_quantity: p.max_quantity === null ? null : Number(p.max_quantity),
      amount: Number(p.amount),
    }))
    .sort((a, b) => a.min_quantity - b.min_quantity)

/** Unitário de uma linha num carrinho novo com a quantidade dada. */
export async function cartUnitPrice(
  api: Api,
  fixture: { regionId: string; variantId: string; store: unknown },
  quantity: number
) {
  const {
    data: { cart },
  } = await api.post("/store/carts", { region_id: fixture.regionId }, fixture.store)
  const res = await api.post(
    `/store/carts/${cart.id}/line-items`,
    { variant_id: fixture.variantId, quantity },
    fixture.store
  )
  return Number(res.data.cart.items[0].unit_price)
}
