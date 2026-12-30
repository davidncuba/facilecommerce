# Triagem do `pnpm audit` (30/12/2026)

Comando: `pnpm audit --prod --json`.

| | crítica | alta | moderada | baixa |
|---|---|---|---|---|
| Antes | 0 | 27 | 16 | 5 |
| Depois dos overrides | 0 | 21 | 8 | 4 |

Os 33 alertas que sobraram são todos do `tar`. Nenhum upgrade de Medusa ou Next foi feito: só `pnpm.overrides` (no `package.json` da raiz) para versões de correção ou menores.

"Chega à produção?" quer dizer: o pacote está na imagem do backend ou na loja **e** há caminho para alguém de fora fazê-lo processar dados. Estar instalado na imagem não basta. A conclusão vem da cadeia de dependências que o `pnpm audit` mostra e da configuração do projeto, não de um teste de exploração.

| Pacote | Gravidade | Chega à produção? | Decisão |
|---|---|---|---|
| `tar` 7.5.24 (`@medusajs/bundler` > `@vercel/nft` > `node-pre-gyp`) | 21 altas, 8 moderadas, 4 baixas | Está na imagem, mas não é usado em requisições: o `node-pre-gyp` só extrai binários na instalação de pacotes nativos. Nada no projeto extrai arquivos enviados por usuários. | **Aceito.** A correção é `tar` 8 (versão maior), fora do que se muda por override. Rever quando o Medusa atualizar o bundler. |
| `axios` 1.20.0 (`@medusajs/telemetry`) | 1 alta, 1 moderada | Instalado no backend; a telemetria está desligada (`MEDUSA_DISABLE_TELEMETRY=true`). | **Corrigido:** 1.23.0. |
| `follow-redirects` 1.16.0 (via `axios`) | 3 altas | Igual ao `axios`. | **Corrigido:** 1.16.3. |
| `brace-expansion` 1.1.18 (`yalc` > `glob`) | 2 altas, 1 moderada | Só ferramenta de desenvolvimento, embora declarada pelo Medusa. Sem entrada de fora. | **Corrigido:** 1.1.22. |
| `minimatch` 11.0.21 (`@medusajs/cli` > `glob`) | 1 moderada | Usado pela linha de comando, com padrões do próprio código. | **Corrigido:** 11.0.31. |
| `ajv` 8.13.0 (`umzug` > `@rushstack`) | 1 moderada | Cadeia das migrações; sem entrada de fora. | **Corrigido:** 8.18.0. |
| `semver` 7.5.4 (mesma cadeia) | 1 moderada | Idem. | **Corrigido:** 7.8.6. |
| `semver` 6.3.1 (loja: `next` > `styled-jsx` > `@babel/core`) | 1 moderada | Só no build da loja. | **Corrigido:** 6.3.2. |
| `protobufjs` 7.6.5 (OpenTelemetry) | 1 moderada, 1 baixa | A instrumentação está desligada (`instrumentation.ts` comentado). | **Corrigido:** 7.6.6. |
| `terser` 5.51.2 (`vite`) | 1 moderada | Só no build. | **Corrigido:** 5.51.4. |

Rode de novo antes do lançamento e a cada atualização do Medusa ou do Next. O CI roda `pnpm audit --audit-level=high` sem bloquear; ele vai continuar apontando o `tar`.
