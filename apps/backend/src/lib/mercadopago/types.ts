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

export type MpCreateOrderBody = {
  type: "online"
  processing_mode: "manual"
  capture_mode: "automatic_async"
  external_reference: string
  total_amount: string
  expiration_time: string
  payer: { email: string }
  items: { title: string; quantity: number; unit_price: string }[]
  config: {
    online: {
      success_url: string
      pending_url: string
      failure_url: string
      auto_return: "all"
    }
    payment_method: {
      max_installments: number
      not_allowed_types: string[]
    }
  }
}
