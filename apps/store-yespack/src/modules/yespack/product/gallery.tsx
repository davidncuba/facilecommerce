"use client"

import { cn } from "@facilecommerce/ui/lib/utils"
import { Package } from "lucide-react"
import Image from "next/image"
import { useState } from "react"

export type GalleryImage = { url: string; alt: string }

function Placeholder() {
  return (
    <div
      data-testid="product-gallery-placeholder"
      aria-hidden
      className="flex aspect-square w-full items-center justify-center rounded-lg bg-muted text-muted-foreground"
    >
      <Package className="size-10" />
    </div>
  )
}

/** Fotos do produto; sem foto (ou com a foto quebrada), o placeholder do ui. */
export default function Gallery({ images }: { images: GalleryImage[] }) {
  const [index, setIndex] = useState(0)
  // urls que falharam ficam de fora
  const [failed, setFailed] = useState<string[]>([])
  const shown = images.filter((image) => !failed.includes(image.url))
  const current = shown[Math.min(index, shown.length - 1)]

  if (!current) {
    return <Placeholder />
  }

  return (
    <div className="flex flex-col gap-3">
      <Image
        key={current.url}
        src={current.url}
        alt={current.alt}
        width={900}
        height={900}
        // só a primeira foto entra antes (a imagem principal da página);
        // `preload` é o nome novo do `priority`, obsoleto no Next 16
        preload={current === shown[0]}
        sizes="(min-width: 1024px) 50vw, 100vw"
        onError={() => setFailed((list) => [...list, current.url])}
        className="aspect-square w-full rounded-lg bg-muted object-cover"
      />
      {shown.length > 1 && (
        <ul
          className="flex gap-2 overflow-x-auto"
          aria-label="Fotos do produto"
        >
          {shown.map((image, position) => (
            <li key={image.url} className="shrink-0">
              <button
                type="button"
                aria-label={`Foto ${position + 1}`}
                aria-current={image === current || undefined}
                onClick={() => setIndex(position)}
                className={cn(
                  "block size-16 overflow-hidden rounded-md border-2 outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  image === current ? "border-primary" : "border-transparent"
                )}
              >
                <Image
                  src={image.url}
                  alt=""
                  width={128}
                  height={128}
                  sizes="64px"
                  onError={() => setFailed((list) => [...list, image.url])}
                  className="size-full object-cover"
                />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
