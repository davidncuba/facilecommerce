import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { LOGO_PNG_BASE64 } from "../../../lib/email/logo-png"

const LOGO = Buffer.from(LOGO_PNG_BASE64, "base64")

/** O logo dos e-mails: público, porque o leitor de e-mail não se autentica. */
export async function GET(_req: MedusaRequest, res: MedusaResponse) {
  res.set({
    "Content-Type": "image/png",
    "Cache-Control": "public, max-age=86400",
  })
  res.send(LOGO)
}
