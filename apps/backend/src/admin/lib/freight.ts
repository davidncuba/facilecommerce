/** Formato de `shipping_method.data.freight` (ver `lib/melhorenvio/types`). */
import type {
  FreightRecord,
  HonoredReason,
} from "../../lib/melhorenvio/types"

export const HONORED_REASON_LABELS: Record<HonoredReason, string> = {
  rule_ended:
    "A regra de frete grátis deixou de valer antes da conclusão do pedido.",
  price_changed: "O preço do frete mudou antes da conclusão do pedido.",
  melhorenvio_unavailable:
    "Não havia cotação atual deste serviço na conclusão do pedido.",
}

export type OrderFreight = Omit<
  FreightRecord,
  "honored" | "honored_reason" | "current_quote"
> & {
  /** Id do método de entrega. */
  id: string
  /** `null` quando o valor pago é o da cotação. */
  honored: {
    reason: HonoredReason
    current_quote: NonNullable<FreightRecord["current_quote"]> | null
  } | null
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value)

/**
 * Os fretes do Melhor Envio dos métodos de entrega do pedido. Pedido antigo ou
 * método de outro provedor não tem registro e fica de fora.
 */
export function readOrderFreight(
  methods: readonly { id: string; data?: unknown }[] | null | undefined
): OrderFreight[] {
  return (methods ?? []).flatMap(({ id, data }) => {
    const freight = isObject(data) ? data.freight : undefined
    if (!isObject(freight) || typeof freight.charged_price !== "number") {
      return []
    }
    const { honored, honored_reason, current_quote, ...record } =
      freight as unknown as FreightRecord
    // Chaves nulas ou ausentes: não houve o que honrar.
    const reason =
      honored === true &&
      honored_reason &&
      honored_reason in HONORED_REASON_LABELS
        ? honored_reason
        : null
    return [
      {
        ...record,
        id,
        volumes: Array.isArray(record.volumes) ? record.volumes : [],
        honored: reason
          ? { reason, current_quote: current_quote ?? null }
          : null,
      },
    ]
  })
}
