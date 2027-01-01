import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { readFileSync } from "fs"
import { dirname, resolve } from "path"
import { loadCurrentStoreProfile } from "../../../lib/store-profile"

/** Por perfil, para não reler o disco a cada pedido. */
const logos = new Map<string, Buffer | null>()

function loadLogo(): Buffer | null {
  const profilePath = process.env.STORE_PROFILE_PATH ?? ""
  let logo = logos.get(profilePath)
  if (logo === undefined) {
    const { email } = loadCurrentStoreProfile()
    logo = email
      ? readFileSync(resolve(dirname(profilePath), email.logoFile))
      : null
    logos.set(profilePath, logo)
  }
  return logo
}

/** O logo dos e-mails: público, porque o leitor de e-mail não se autentica. */
export async function GET(_req: MedusaRequest, res: MedusaResponse) {
  const logo = loadLogo()
  if (!logo) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "A loja não tem logo de e-mail.")
  }
  res.set({
    "Content-Type": "image/png",
    "Cache-Control": "public, max-age=86400",
  })
  res.send(logo)
}
