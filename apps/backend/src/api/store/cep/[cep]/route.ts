import { MedusaResponse, MedusaStoreRequest } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { lookupCep } from "../../../../lib/cep/lookup"

/** Endereço de um CEP, para o preenchimento no checkout. */
export async function GET(req: MedusaStoreRequest, res: MedusaResponse) {
  const cep = req.params.cep.replace(/[-.]/g, "")
  if (!/^\d{8}$/.test(cep)) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "CEP inválido. Informe os 8 dígitos."
    )
  }

  const result = await lookupCep(cep)
  if (result === "not_found") {
    res.status(404).json({
      message:
        "CEP não encontrado. Confira o número ou preencha o endereço.",
    })
    return
  }
  if (result === "unavailable") {
    res.status(503).json({ message: "Consulta de CEP indisponível." })
    return
  }

  res.json({ cep: result })
}
