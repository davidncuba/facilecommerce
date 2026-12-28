import { getBaseURL } from "@lib/util/env"
import { Metadata } from "next"
import "styles/globals.css"

import { Toaster } from "@facilecommerce/ui/components/sonner"
import { Archivo, Inter } from "next/font/google"

// As duas são fontes variáveis: o eixo de peso cobre 400–900 (Archivo) e
// 400–700 (Inter). As variáveis vão no <html> e substituem o padrão do tema
// (o `:root` do yespack.css), por isso o CSS das fontes vem depois do globals.
const archivo = Archivo({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-heading",
})

const inter = Inter({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-body",
})

export const metadata: Metadata = {
  metadataBase: new URL(getBaseURL()),
}

export default function RootLayout(props: { children: React.ReactNode }) {
  return (
    <html
      lang="pt-BR"
      data-mode="light"
      className={`${archivo.variable} ${inter.variable}`}
    >
      <head>
        <link rel="ucp" href="/.well-known/ucp" />
      </head>
      <body>
        <main className="relative">{props.children}</main>
        <Toaster position="top-center" />
      </body>
    </html>
  )
}
