/** JSON sem `<`, para nenhum texto dos dados fechar a tag `<script>`. */
export const serializeJsonLd = (data: object) =>
  JSON.stringify(data).replace(/</g, "\\u003c")

/** Dados estruturados na página (componente de servidor). */
export default function JsonLd({ data }: { data: object }) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: serializeJsonLd(data) }}
    />
  )
}
