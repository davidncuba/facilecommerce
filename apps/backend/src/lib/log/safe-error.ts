/** Um nome ou código que só tem letras, números e `_.-`, sem espaço nem `@`. */
const IDENTIFIER = /^[A-Za-z][\w.-]{0,63}$/

const field = (value: unknown) =>
  typeof value === "number" && Number.isFinite(value)
    ? String(value)
    : typeof value === "string" && IDENTIFIER.test(value)
      ? value
      : undefined

const status = (value: unknown) =>
  typeof value === "number" && Number.isInteger(value) ? String(value) : undefined

/**
 * O erro de um serviço externo (Mercado Pago, Melhor Envio, SES, Redis, CEP),
 * para o log: só `name`, `code` e `status`/`statusCode`. A mensagem e o corpo
 * da resposta podem repetir os dados do comprador, então nunca entram.
 */
export function describeExternalError(error: unknown): string {
  const source = (error && typeof error === "object" ? error : {}) as Record<
    string,
    unknown
  >
  const name = typeof source.name === "string" && IDENTIFIER.test(source.name)
    ? source.name
    : "Error"
  const code = field(source.code)
  const httpStatus = status(source.status) ?? status(source.statusCode)
  return [name, code && `code=${code}`, httpStatus && `status=${httpStatus}`]
    .filter(Boolean)
    .join(" ")
}
