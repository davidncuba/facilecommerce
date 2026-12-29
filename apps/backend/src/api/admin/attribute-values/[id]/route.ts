import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { AttributeValueUpdate } from "../../../../modules/product-specs/validation"
import {
  deleteAttributeValueWorkflow,
  updateAttributeValueWorkflow,
} from "../../../../workflows/product-specs/attribute-values"

/**
 * Responde o 409 de valor em uso com a mensagem e os produtos: o tratador
 * padrão troca a mensagem de CONFLICT por um texto genérico, e o admin precisa
 * dizer onde o valor está em uso. Devolve `false` para os outros erros.
 */
function sendInUse(error: unknown, res: MedusaResponse): boolean {
  if (
    !MedusaError.isMedusaError(error) ||
    error.type !== MedusaError.Types.CONFLICT
  ) {
    return false
  }
  const { products = [] } = error as { products?: unknown[] }
  res.status(409).json({ type: error.type, message: error.message, products })
  return true
}

export async function POST(
  req: MedusaRequest<AttributeValueUpdate>,
  res: MedusaResponse
) {
  try {
    const { result } = await updateAttributeValueWorkflow(req.scope).run({
      input: { ...req.validatedBody, id: req.params.id },
    })
    res.json({ attribute_value: result })
  } catch (error) {
    if (!sendInUse(error, res)) {
      throw error
    }
  }
}

export async function DELETE(req: MedusaRequest, res: MedusaResponse) {
  const { id } = req.params
  try {
    await deleteAttributeValueWorkflow(req.scope).run({ input: id })
  } catch (error) {
    if (!sendInUse(error, res)) {
      throw error
    }
    return
  }
  res.json({ id, object: "attribute_value", deleted: true })
}
