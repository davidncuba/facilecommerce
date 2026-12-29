import { Metadata } from "next"
import { notFound } from "next/navigation"

import { retrieveConfirmedOrder } from "@lib/data/order-confirmation"
import OrderConfirmed from "@modules/yespack/order/order-confirmed"

export const metadata: Metadata = {
  title: "Pedido confirmado",
  robots: { index: false, follow: false },
}

// Dados de um cliente: nunca pré-renderizar.
export const dynamic = "force-dynamic"

export default async function PedidoConfirmado(props: {
  params: Promise<{ id: string }>
}) {
  const { id } = await props.params
  const confirmed = await retrieveConfirmedOrder(id)

  if (!confirmed) {
    notFound()
  }

  return <OrderConfirmed {...confirmed} />
}
