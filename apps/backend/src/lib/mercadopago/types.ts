export type MpPayment = {
  id: string
  /** Valor-base, sem os juros do parcelamento. */
  amount: string
  paid_amount?: string
  status: string
  status_detail: string
}

export type MpRefund = {
  id: string
  transaction_id?: string
  amount: string
  status?: string
}

export type MpOrder = {
  id: string
  status: string
  status_detail: string
  external_reference: string
  total_amount: string
  total_paid_amount?: string
  checkout_url?: string
  transactions?: { payments?: MpPayment[]; refunds?: MpRefund[] }
}

/** Dados do comprador além do e-mail: todos opcionais. */
export type MpPayerExtras = {
  first_name?: string
  last_name?: string
  identification?: { type: "CPF" | "CNPJ"; number: string }
  phone?: { area_code: string; number: string }
}

export type MpCreateOrderBody = {
  type: "online"
  processing_mode: "manual"
  capture_mode: "automatic_async"
  external_reference: string
  total_amount: string
  expiration_time: string
  payer: { email: string } & MpPayerExtras
  items: {
    title: string
    quantity: number
    unit_price: string
    description?: string
    category_id?: string
  }[]
  additional_info?: { "payer.registration_date"?: string }
  config: {
    statement_descriptor?: string
    online: {
      success_url: string
      pending_url: string
      failure_url: string
      auto_return: "all"
      transaction_security?: {
        validation: "on_fraud_risk"
        liability_shift: "required"
      }
    }
    payment_method: {
      max_installments: number
      not_allowed_types: string[]
    }
  }
}
