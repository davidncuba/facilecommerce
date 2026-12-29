import { Metadata } from "next"

import { getBaseURL } from "@lib/util/env"
import Footer from "@modules/yespack/layout/footer"
import Header from "@modules/yespack/layout/header"

export const metadata: Metadata = {
  metadataBase: new URL(getBaseURL()),
}

// Rotas da loja em português, sem país na URL: a região é fixa no Brasil
// (`@lib/yespack/region-constants`).
export default function LojaLayout(props: { children: React.ReactNode }) {
  return (
    <>
      <Header />
      {props.children}
      <Footer />
    </>
  )
}
