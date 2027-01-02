/**
 * Limpeza dos eventos do Sentry antes do envio: nenhum dado pessoal do
 * comprador (e-mail, CPF/CNPJ, telefone, CEP, endereço) nem segredo sai do
 * servidor ou do navegador. Vale para o backend e para as lojas.
 */

export const REMOVED = "[removido]"

/** Os campos do evento que a limpeza lê; o resto passa como veio. */
export type SentryLikeEvent = {
  message?: unknown
  logentry?: unknown
  transaction?: unknown
  exception?: unknown
  breadcrumbs?: unknown
  request?: unknown
  user?: unknown
  server_name?: unknown
  threads?: unknown
  extra?: unknown
  contexts?: unknown
  tags?: unknown
}

export type SentryLikeBreadcrumb = {
  category?: unknown
  message?: unknown
  data?: unknown
}

// A ordem importa: o token longo e o e-mail saem antes dos números, e o CNPJ
// antes do CPF, para um pedaço de um não sobrar como outro.
const PATTERNS: RegExp[] = [
  /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi,
  // `\b` trata `_` como letra: o ULID de um id do Medusa (`order_01H...`) fica.
  /\b[A-Za-z0-9]{24,}\b/g,
  /\b\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}\b/g,
  /\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g,
  /(?:\+?55[\s-]?)?(?:\(\d{2}\)|\b\d{2})[\s-]?9?\d{4}[\s-]?\d{4}\b/g,
  /\b\d{5}-?\d{3}\b/g,
]

/** Chaves cujo valor sai inteiro, em qualquer profundidade. */
const SENSITIVE_KEY =
  /e-?mail|cpf|cnpj|document|phone|telefone|celular|address|endere[cç]o|postal_?code|zip_?code|(^|[_.-])cep($|[_.-])|token|secret|password|passwd|senha|authorization|cookie|api[_-]?key|query_string|^http\.(query|fragment)$/i

/** Ids que o Sentry usa para ligar eventos: parecem tokens, mas não são. */
const KEPT_KEYS = new Set(["trace_id", "span_id", "parent_span_id"])

/** Chaves com uma URL: a query (onde vão tokens e e-mails) sai. */
const URL_KEYS = new Set(["url", "from", "to", "href"])

const MAX_DEPTH = 12

/** Troca por `[removido]` cada dado pessoal ou token de um texto. */
export function scrubText(text: string): string {
  return PATTERNS.reduce((result, pattern) => result.replace(pattern, REMOVED), text)
}

const withoutQuery = (url: string) => url.replace(/[?#].*$/s, "")

/** A URL sem a query e o fragmento, e com o caminho limpo. */
export function stripQuery(url: string): string {
  return scrubText(withoutQuery(url))
}

function scrubValue(value: unknown, seen: WeakSet<object>, depth: number): unknown {
  if (typeof value === "string") {
    return scrubText(value)
  }
  if (!value || typeof value !== "object") {
    return value
  }
  if (depth > MAX_DEPTH || seen.has(value)) {
    return REMOVED
  }
  seen.add(value)
  if (Array.isArray(value)) {
    return value.map((item) => scrubValue(item, seen, depth + 1))
  }
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [
      key,
      scrubEntry(key, item, seen, depth + 1),
    ])
  )
}

function scrubEntry(
  key: string,
  value: unknown,
  seen: WeakSet<object>,
  depth: number
): unknown {
  if (KEPT_KEYS.has(key)) {
    return value
  }
  if (SENSITIVE_KEY.test(key)) {
    return REMOVED
  }
  if (URL_KEYS.has(key) && typeof value === "string") {
    return stripQuery(value)
  }
  return scrubValue(value, seen, depth)
}

/** Limpa um valor qualquer (objeto, lista ou texto). */
export function scrubData<T>(value: T): T {
  return scrubValue(value, new WeakSet(), 0) as T
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value)

/**
 * Do pedido ficam só o método e a URL sem query: cabeçalhos, cookies, corpo e
 * query podem levar sessão, token ou os dados do checkout.
 */
const DROPPED_REQUEST_KEYS = new Set(["cookies", "headers", "data", "query_string", "env"])

function scrubRequest(request: unknown): unknown {
  if (!isObject(request)) {
    return request
  }
  const kept = Object.fromEntries(
    Object.entries(request).filter(([key]) => !DROPPED_REQUEST_KEYS.has(key))
  )
  return scrubData(kept)
}

const scrubLines = (lines: unknown) =>
  Array.isArray(lines)
    ? lines.map((line) => (typeof line === "string" ? scrubText(line) : line))
    : lines

/**
 * Do quadro da pilha, o arquivo e a linha ficam (um nome de arquivo parece
 * token); as linhas do código em volta são limpas, e as variáveis locais saem.
 */
function scrubFrame(frame: unknown): unknown {
  if (!isObject(frame)) {
    return frame
  }
  // Sem `vars`: as variáveis locais saem inteiras.
  const { vars: _vars, ...rest } = frame
  return {
    ...rest,
    // No navegador, o arquivo é uma URL: a query sai. O resto do caminho fica
    // como veio, porque o hash de um chunk parece token.
    ...(typeof rest.filename === "string" && { filename: withoutQuery(rest.filename) }),
    ...(typeof rest.abs_path === "string" && { abs_path: withoutQuery(rest.abs_path) }),
    ...(typeof rest.context_line === "string" && {
      context_line: scrubText(rest.context_line),
    }),
    ...(rest.pre_context !== undefined && { pre_context: scrubLines(rest.pre_context) }),
    ...(rest.post_context !== undefined && { post_context: scrubLines(rest.post_context) }),
  }
}

function scrubStacktrace(stacktrace: unknown): unknown {
  if (!isObject(stacktrace) || !Array.isArray(stacktrace.frames)) {
    return stacktrace
  }
  return { ...stacktrace, frames: stacktrace.frames.map(scrubFrame) }
}

function scrubException(exception: unknown): unknown {
  if (!isObject(exception) || !Array.isArray(exception.values)) {
    return exception
  }
  return {
    ...exception,
    values: exception.values.map((item) =>
      isObject(item)
        ? {
            ...item,
            ...(typeof item.value === "string" && { value: scrubText(item.value) }),
            ...(typeof item.type === "string" && { type: scrubText(item.type) }),
            ...(item.stacktrace !== undefined && {
              stacktrace: scrubStacktrace(item.stacktrace),
            }),
            ...(isObject(item.mechanism) &&
              item.mechanism.data !== undefined && {
                mechanism: { ...item.mechanism, data: scrubData(item.mechanism.data) },
              }),
          }
        : item
    ),
  }
}

/**
 * O `beforeBreadcrumb` do Sentry. O do console sai inteiro: o log é texto
 * livre, com nomes e endereços que nenhum padrão reconhece.
 */
export function scrubBreadcrumb<T extends SentryLikeBreadcrumb>(breadcrumb: T): T | null {
  if (breadcrumb.category === "console") {
    return null
  }
  return {
    ...breadcrumb,
    ...(typeof breadcrumb.message === "string" && {
      message: scrubText(breadcrumb.message),
    }),
    ...(breadcrumb.data !== undefined && { data: scrubData(breadcrumb.data) }),
  }
}

/** O `beforeSend` do Sentry: o evento sem dados pessoais, com a mesma forma. */
export function scrubEvent<T extends SentryLikeEvent>(event: T): T {
  const result: SentryLikeEvent = { ...event }
  delete result.user
  // O nome da máquina: no computador de quem desenvolve, é o nome da pessoa.
  delete result.server_name
  if (result.request !== undefined) result.request = scrubRequest(result.request)
  if (typeof result.message === "string") result.message = scrubText(result.message)
  if (result.logentry !== undefined) result.logentry = scrubData(result.logentry)
  if (typeof result.transaction === "string") {
    result.transaction = stripQuery(result.transaction)
  }
  if (result.exception !== undefined) result.exception = scrubException(result.exception)
  if (isObject(result.threads) && Array.isArray(result.threads.values)) {
    result.threads = {
      ...result.threads,
      values: result.threads.values.map((thread) =>
        isObject(thread) && thread.stacktrace !== undefined
          ? { ...thread, stacktrace: scrubStacktrace(thread.stacktrace) }
          : thread
      ),
    }
  }
  if (Array.isArray(result.breadcrumbs)) {
    result.breadcrumbs = result.breadcrumbs
      .map((item) => (isObject(item) ? scrubBreadcrumb(item) : item))
      .filter((item) => item !== null)
  }
  for (const key of ["extra", "contexts", "tags"] as const) {
    if (result[key] !== undefined) result[key] = scrubData(result[key])
  }
  return result as T
}
