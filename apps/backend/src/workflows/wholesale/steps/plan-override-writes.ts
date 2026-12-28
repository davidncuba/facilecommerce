import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import {
  ContainerRegistrationKeys,
  MedusaError,
} from "@medusajs/framework/utils"
import { loadOverrides, loadTiers } from "../../../lib/wholesale/load"
import type { OverridesInput } from "../../../modules/wholesale/validation"
import type { OverrideData } from "./write-overrides"

export type SaveOverridesInput = OverridesInput & { variant_id: string }

export type ApplyToAllInput = { product_id: string; from_variant_id: string }

const tierMinimums = async (container: Parameters<typeof loadTiers>[0]) =>
  new Set((await loadTiers(container)).map((tier) => tier.min_quantity))

/** Sobrescritas de variantes excluídas, para apagar ao salvar. */
export const findGhostOverridesStep = createStep(
  "find-ghost-overrides",
  async (_: void, { container }) => {
    const { ghosts } = await loadOverrides(container)
    return new StepResponse(ghosts)
  }
)

/**
 * Alteração por faixa: faixa não enviada é mantida e `unit_amount` null apaga.
 * Valor novo só para faixa que existe (órfã só pode ser apagada).
 */
export const planSaveOverridesStep = createStep(
  "plan-save-overrides",
  async (input: SaveOverridesInput, { container }) => {
    const query = container.resolve(ContainerRegistrationKeys.QUERY)
    const { data } = await query.graph({
      entity: "product_variant",
      fields: ["id"],
      filters: { id: input.variant_id },
    })
    if (!data.length) {
      throw new MedusaError(
        MedusaError.Types.NOT_FOUND,
        `Variante ${input.variant_id} não encontrada.`
      )
    }

    const tiers = await tierMinimums(container)
    const create: OverrideData[] = []
    for (const { tier_min_quantity, unit_amount } of input.overrides) {
      if (unit_amount === null) {
        continue
      }
      if (!tiers.has(tier_min_quantity)) {
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          `Não existe faixa que comece em ${tier_min_quantity}.`
        )
      }
      create.push({
        variant_id: input.variant_id,
        tier_min_quantity,
        unit_amount,
      })
    }

    const sent = new Set(input.overrides.map((o) => o.tier_min_quantity))
    const { overrides, ghosts } = await loadOverrides(container)
    const remove = overrides.filter(
      (o) => o.variant_id === input.variant_id && sent.has(o.tier_min_quantity)
    )

    return new StepResponse({
      remove: [...remove, ...ghosts],
      create,
      variant_ids: [input.variant_id],
    })
  }
)

/**
 * As outras variantes do produto passam a ter exatamente as sobrescritas da
 * variante de origem (sem as órfãs).
 */
export const planApplyToAllStep = createStep(
  "plan-apply-to-all",
  async (input: ApplyToAllInput, { container }) => {
    const query = container.resolve(ContainerRegistrationKeys.QUERY)
    const {
      data: [product],
    } = await query.graph({
      entity: "product",
      fields: ["id", "variants.id"],
      filters: { id: input.product_id },
    })
    if (!product) {
      throw new MedusaError(
        MedusaError.Types.NOT_FOUND,
        `Produto ${input.product_id} não encontrado.`
      )
    }
    const variantIds: string[] = product.variants.map((variant: { id: string }) => variant.id)
    if (!variantIds.includes(input.from_variant_id)) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        `A variante ${input.from_variant_id} não é deste produto.`
      )
    }

    const targets = variantIds.filter((id) => id !== input.from_variant_id)
    const tiers = await tierMinimums(container)
    const { overrides, ghosts } = await loadOverrides(container)
    const source = overrides.filter(
      (o) =>
        o.variant_id === input.from_variant_id &&
        tiers.has(o.tier_min_quantity)
    )

    return new StepResponse({
      remove: [
        ...overrides.filter((o) => targets.includes(o.variant_id)),
        ...ghosts,
      ],
      create: targets.flatMap((variant_id) =>
        source.map(({ tier_min_quantity, unit_amount }) => ({
          variant_id,
          tier_min_quantity,
          unit_amount,
        }))
      ),
      variant_ids: targets,
    })
  }
)
