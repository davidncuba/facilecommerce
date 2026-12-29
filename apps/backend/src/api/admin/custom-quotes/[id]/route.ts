import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { CUSTOM_QUOTE_MODULE } from "../../../../modules/custom-quote"
import CustomQuoteModuleService from "../../../../modules/custom-quote/service"
import { CustomQuoteStatusInput } from "../../../../modules/custom-quote/validation"
import { updateCustomQuoteStatusWorkflow } from "../../../../workflows/custom-quote/custom-quotes"

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const service =
    req.scope.resolve<CustomQuoteModuleService>(CUSTOM_QUOTE_MODULE)
  const custom_quote = await service.retrieveCustomQuote(req.params.id)
  res.json({ custom_quote })
}

export async function POST(
  req: MedusaRequest<CustomQuoteStatusInput>,
  res: MedusaResponse
) {
  const { result } = await updateCustomQuoteStatusWorkflow(req.scope).run({
    input: { ...req.validatedBody, id: req.params.id },
  })
  res.json({ custom_quote: result })
}
