import { Badge } from "@facilecommerce/ui/components/badge"
import { formatMoney } from "@facilecommerce/ui/lib/money"
import type { FreightOption, FreightView } from "@lib/data/freight"
import { STORE_CURRENCY, STORE_LOCALE } from "@lib/yespack/region-constants"

/** Por que não há opção para escolher. `no_address` é de cada tela. */
export const FREIGHT_MESSAGES: Record<
  Exclude<FreightView["status"], "ok" | "no_address">,
  string
> = {
  unavailable:
    "Não conseguimos calcular o frete agora. Tente de novo em alguns minutos.",
  rate_limited:
    "Muitas consultas de frete. Aguarde alguns minutos e tente de novo.",
  no_service:
    "Não encontramos opção de entrega para este pedido. Fale conosco para combinar o frete.",
  missing_data:
    "Não conseguimos calcular o frete de um dos produtos. Fale conosco para combinar o frete.",
}

export const FREIGHT_RETRY = "Tentar de novo"

/** Os status em que uma nova consulta pode dar certo. */
export const canRetryFreight = (status: FreightView["status"]) =>
  status === "unavailable" || status === "rate_limited"

/** Nome, preço (ou `Frete grátis`) e prazo de uma opção de entrega. */
export default function FreightOptionLabel({
  option,
}: {
  option: FreightOption
}) {
  return (
    <span className="flex min-w-0 flex-col">
      <span className="flex flex-wrap items-center gap-x-2 font-medium">
        {option.name} — {formatMoney(option.amount, STORE_CURRENCY, STORE_LOCALE)}
        {option.free && <Badge variant="wholesale">Frete grátis</Badge>}
      </span>
      <span className="text-muted-foreground">
        Chega em até {option.totalDays}{" "}
        {option.totalDays === 1 ? "dia útil" : "dias úteis"}
      </span>
    </span>
  )
}
