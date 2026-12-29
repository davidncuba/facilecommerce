import { Metadata } from "next"

import { getBaseURL } from "@lib/util/env"
import { STORE_NAME } from "@lib/yespack/store-constants"
import Footer from "@modules/yespack/layout/footer"
import Header from "@modules/yespack/layout/header"

export const metadata: Metadata = {
  metadataBase: new URL(getBaseURL()),
  title: { template: `%s | ${STORE_NAME}`, default: STORE_NAME },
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
