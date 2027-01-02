/**
 * O `dataCollection` do Sentry (SDK 11) com tudo o que pode ter dado pessoal
 * desligado: usuário, cookies, cabeçalhos, corpos, query, variáveis locais e o
 * nome da máquina. É o que o `sendDefaultPii: false` fazia nas versões
 * anteriores; o SDK 11 tirou essa opção. Só as linhas do código em volta de
 * cada quadro da pilha ficam (e o `scrubEvent` as limpa).
 */
export const NO_PERSONAL_DATA_COLLECTION = {
  userInfo: false,
  cookies: false,
  httpHeaders: false,
  httpBodies: [] as never[],
  urlQueryParams: false,
  graphQL: { document: false, variables: false },
  genAI: { inputs: false, outputs: false },
  mcp: { inputs: false, outputs: false },
  databaseQueryData: false,
  queues: false,
  hostName: false,
  stackFrameVariables: false,
  frameContextLines: 5,
}
