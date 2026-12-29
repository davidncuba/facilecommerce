import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import {
  attributeOptionError,
  canonicalValue,
  normalizeLabel,
} from "../../../../../lib/product-specs/attribute-options"
import {
  loadOptionsWithValues,
  loadProductAttributeOptions,
} from "../../../../../lib/product-specs/load"
import { AttributeOptionSwap } from "../../../../../modules/product-specs/validation"
import { swapAttributeOptionValueWorkflow } from "../../../../../workflows/product-specs/swap-attribute-option-value"

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  res.json(await loadProductAttributeOptions(req.scope, req.params.id))
}

/** Troca um valor de opção Cor/Visor pelo rótulo da lista de Atributos. */
export async function POST(req: MedusaRequest<AttributeOptionSwap>, res: MedusaResponse) {
  const productId = req.params.id
  const { value_id, label } = req.validatedBody
  const { options, choices } = await loadProductAttributeOptions(
    req.scope,
    productId
  )
  const option = options.find((o) => o.values.some((v) => v.id === value_id))
  if (!option) {
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      "O valor não é de uma opção Cor ou Visor deste produto."
    )
  }
  const value = canonicalValue(label, choices[option.kind])
  if (value === null) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      attributeOptionError(option.kind, label)
    )
  }
  // A opção pode ter, de outros produtos, valores que este não liga.
  const [saved] = await loadOptionsWithValues(req.scope, [option.option_id])
  const taken = (saved?.values ?? []).some(
    (v) => v.id !== value_id && normalizeLabel(v.value) === normalizeLabel(value)
  )
  if (taken) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `A opção ${option.title} já tem o valor "${value}".`
    )
  }
  await swapAttributeOptionValueWorkflow(req.scope).run({
    input: { value_id, value },
  })
  res.json(await loadProductAttributeOptions(req.scope, productId))
}
