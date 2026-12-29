import { sdk } from "@lib/config"
import { getSiteOrigin } from "@lib/util/site"
import type { MetadataRoute } from "next"

// Rotas da loja, sem país na URL (a região é fixa no Brasil).
const STATIC_PATHS = [
  "",
  "/produtos",
  "/atacado",
  "/personalizadas",
  "/sobre",
  "/politicas/privacidade",
  "/politicas/entregas",
  "/politicas/trocas",
  "/politicas/condicoes",
]
const PAGE_SIZE = 200

type Page<T> = { items: T[]; count: number }

async function listAll<T>(fetchPage: (offset: number) => Promise<Page<T>>) {
  const all: T[] = []
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const { items, count } = await fetchPage(offset)
    all.push(...items)
    if (offset + PAGE_SIZE >= count || !items.length) {
      return all
    }
  }
}

type Entry = {
  handle?: string | null
  updated_at?: string | Date | null
  status?: string | null
  is_active?: boolean | null
  is_internal?: boolean | null
}

// A API da loja já devolve só produtos publicados e categorias ativas e
// públicas; o filtro daqui garante isso no sitemap. A categoria não traz
// `is_active` na API da loja: só sai a que vier marcada como oculta.
const isPublished = (product: Entry) =>
  !product.status || product.status === "published"
const isVisibleCategory = (category: Entry) =>
  category.is_active !== false && category.is_internal !== true

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [origin, products, categories] = await Promise.all([
    getSiteOrigin(),
    listAll<Entry>((offset) =>
      sdk.store.product
        .list({ fields: "handle,updated_at,status", limit: PAGE_SIZE, offset })
        .then((res) => ({ items: res.products, count: res.count }))
    ),
    listAll<Entry>((offset) =>
      sdk.store.category
        .list({ fields: "handle,updated_at", limit: PAGE_SIZE, offset })
        .then((res) => ({ items: res.product_categories, count: res.count }))
    ),
  ])

  const toEntries = (base: string, prefix: string, items: Entry[]) =>
    items
      .filter((item) => item.handle)
      .map((item) => ({
        url: `${base}/${prefix}/${item.handle}`,
        lastModified: item.updated_at ? new Date(item.updated_at) : undefined,
      }))

  return [
    ...STATIC_PATHS.map((path) => ({ url: `${origin}${path}` })),
    ...toEntries(origin, "produto", products.filter(isPublished)),
    ...toEntries(origin, "categoria", categories.filter(isVisibleCategory)),
  ]
}
