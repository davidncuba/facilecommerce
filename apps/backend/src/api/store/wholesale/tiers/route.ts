import {
  MedusaResponse,
  MedusaStoreRequest,
} from "@medusajs/framework/http"
import { loadCurrentStoreProfile } from "../../../../lib/store-profile"
import { loadTiers } from "../../../../lib/wholesale/load"

/** Faixas padrão da loja; lista vazia com o atacado desligado. */
export async function GET(req: MedusaStoreRequest, res: MedusaResponse) {
  const tiers = loadCurrentStoreProfile().features.wholesale
    ? await loadTiers(req.scope)
    : []
  res.json({ tiers })
}
