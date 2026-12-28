import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { AttributeValueUpdate } from "../../../../modules/product-specs/validation"
import {
  deleteAttributeValueWorkflow,
  updateAttributeValueWorkflow,
} from "../../../../workflows/product-specs/attribute-values"

export async function POST(
  req: MedusaRequest<AttributeValueUpdate>,
  res: MedusaResponse
) {
  const { result } = await updateAttributeValueWorkflow(req.scope).run({
    input: { ...req.validatedBody, id: req.params.id },
  })
  res.json({ attribute_value: result })
}

export async function DELETE(req: MedusaRequest, res: MedusaResponse) {
  const { id } = req.params
  try {
    await deleteAttributeValueWorkflow(req.scope).run({ input: id })
  } catch (error) {
    // O tratador padrão troca a mensagem de CONFLICT por um texto genérico, e
    // o admin precisa dizer que o valor está em uso.
    if (
      !MedusaError.isMedusaError(error) ||
      error.type !== MedusaError.Types.CONFLICT
    ) {
      throw error
    }
    res.status(409).json({ type: error.type, message: error.message })
    return
  }
  res.json({ id, object: "attribute_value", deleted: true })
}
