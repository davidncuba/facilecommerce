"use client"

import Image from "next/image"
import Link from "next/link"
import type { ComponentProps } from "react"

import { ProductCard } from "@facilecommerce/ui/components/product-card"
import { STORE_CURRENCY, STORE_LOCALE } from "@lib/yespack/region-constants"

import type { ProductCardData } from "./product-card-data"

type CardImageProps = Omit<ComponentProps<typeof Image>, "width" | "height">

/**
 * `next/image` no formato que o `ProductCard` usa (`src`, `alt`, `loading`,
 * `className`, `onError`), repassando todas as props.
 */
function CardImage({ alt, ...props }: CardImageProps) {
  return (
    <Image
      {...props}
      alt={alt}
      width={600}
      height={600}
      sizes="(min-width: 1024px) 25vw, (min-width: 640px) 33vw, 50vw"
    />
  )
}

/**
 * Card do catálogo. Fica no cliente porque `Link` e a imagem são passados
 * como componente: função não atravessa a fronteira servidor/cliente.
 */
export default function CatalogCard({
  item,
  className,
}: {
  item: ProductCardData
  className?: string
}) {
  return (
    <ProductCard
      {...item}
      className={className}
      currencyCode={STORE_CURRENCY}
      locale={STORE_LOCALE}
      linkComponent={Link}
      imageComponent={CardImage}
    />
  )
}
