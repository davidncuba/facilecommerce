import { Metadata } from "next"
import { notFound } from "next/navigation"

import { retrieveCart } from "@lib/data/cart"
import { retrieveCustomer } from "@lib/data/customer"
import CartTemplate from "@modules/cart/templates"

export const metadata: Metadata = {
  title: "Carrinho",
}

// O carrinho é de cada visitante (cookie): nunca pré-renderizar.
export const dynamic = "force-dynamic"

// Provisório: serve o carrinho do starter (o mesmo de `/br/cart`, que agora
// redireciona para cá) até a Task 8 refazer esta página.
export default async function Carrinho() {
  const cart = await retrieveCart().catch((error) => {
    console.error(error)
    return notFound()
  })

  const customer = await retrieveCustomer()

  return <CartTemplate cart={cart} customer={customer} />
}
