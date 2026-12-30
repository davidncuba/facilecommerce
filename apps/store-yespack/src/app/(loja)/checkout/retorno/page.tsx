import { Metadata } from "next"
import { redirect } from "next/navigation"

import PaymentReturn from "@modules/yespack/checkout/payment-return"

export const metadata: Metadata = {
  title: "Pagamento",
  robots: { index: false, follow: false },
}

export const dynamic = "force-dynamic"

/** Para onde o Mercado Pago devolve o cliente (`?resultado=`). */
export default async function RetornoDoPagamento(props: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const { resultado } = await props.searchParams

  if (resultado === "falha") {
    redirect("/carrinho?error=payment_failed")
  }

  return (
    <PaymentReturn
      result={resultado === "aprovado" ? "aprovado" : "pendente"}
    />
  )
}
