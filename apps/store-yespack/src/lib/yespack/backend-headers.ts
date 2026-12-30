/**
 * Cabeçalhos das chamadas do servidor da loja ao backend. O backend limita por
 * IP e só aceita o IP informado com o segredo da loja; sem um dos dois, não vai
 * nada.
 */
export function backendHeaders(ip: string | null): Record<string, string> {
  const secret = process.env.STORE_SERVER_SECRET?.trim()

  return ip && secret
    ? { "x-facile-client-ip": ip, "x-facile-store-secret": secret }
    : {}
}
