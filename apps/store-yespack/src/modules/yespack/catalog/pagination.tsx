import Link from "next/link"

import { Button } from "@facilecommerce/ui/components/button"

/** Anterior/próxima com `?page=`; com uma página só, não aparece. */
export default function Pagination({
  basePath,
  page,
  totalPages,
}: {
  basePath: string
  page: number
  totalPages: number
}) {
  if (totalPages <= 1) {
    return null
  }

  const href = (target: number) =>
    target <= 1 ? basePath : `${basePath}?page=${target}`

  return (
    <nav
      aria-label="Paginação"
      className="flex items-center justify-between gap-3"
    >
      {page > 1 ? (
        <Button asChild variant="outline" size="sm">
          <Link href={href(page - 1)} rel="prev">
            Anterior
          </Link>
        </Button>
      ) : (
        <span />
      )}
      <span className="text-sm text-muted-foreground tabular-nums">
        Página {page} de {totalPages}
      </span>
      {page < totalPages ? (
        <Button asChild variant="outline" size="sm">
          <Link href={href(page + 1)} rel="next">
            Próxima
          </Link>
        </Button>
      ) : (
        <span />
      )}
    </nav>
  )
}
