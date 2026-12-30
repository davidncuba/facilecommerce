import { MERCADOPAGO_PROVIDER_ID } from "../../modules/mercadopago-payment"

export const SYSTEM_PAYMENT_PROVIDER = "pp_system_default"

/**
 * Providers que a região deve ter, a partir dos atuais. O pagamento de teste só
 * sai em produção: em desenvolvimento e teste ele fica, e a loja não o oferece
 * fora deles.
 */
export function regionPaymentProviders(
  current: string[],
  options: { mercadopago: boolean; production: boolean }
): string[] {
  const providers = new Set(current)
  if (options.mercadopago) {
    providers.add(MERCADOPAGO_PROVIDER_ID)
  }
  if (options.production) {
    providers.delete(SYSTEM_PAYMENT_PROVIDER)
  }
  return [...providers]
}
