import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { clientIp, hitRateLimit } from "../../../lib/rate-limit"
import { CustomQuoteInput } from "../../../modules/custom-quote/validation"
import { createCustomQuoteWorkflow } from "../../../workflows/custom-quote/custom-quotes"

const RATE_LIMIT = { limit: 5, windowSeconds: 10 * 60 }

export async function POST(
  req: MedusaRequest<CustomQuoteInput>,
  res: MedusaResponse
) {
  if (await hitRateLimit(`rl:custom-quote:${clientIp(req)}`, RATE_LIMIT)) {
    res.status(429).json({
      message:
        "Muitos envios em pouco tempo. Tente de novo em alguns minutos.",
    })
    return
  }

  const { website, ...input } = req.validatedBody
  // Honeypot preenchido: responde igual ao sucesso e não grava.
  if (!website) {
    await createCustomQuoteWorkflow(req.scope).run({ input })
  }

  res.status(201).json({ ok: true })
}
