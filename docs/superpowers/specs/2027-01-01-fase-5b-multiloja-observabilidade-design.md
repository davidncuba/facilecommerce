# Fase 5b: várias lojas na mesma EC2, Sentry, restauração do backup e runbook

**Data:** 2027-01-01. **Status:** aguardando aprovação do responsável.
**Roadmap:** [`2026-12-28-roadmap-ate-producao.md`](../plans/2026-12-28-roadmap-ate-producao.md), Fase 5 (5b).

## Por que agora

A próxima loja será a MakeCub (Reino Unido, Fase 7). O responsável quer deixar o deploy pronto para várias lojas **antes** do lançamento da Yespack (decisão de 2027-01-01, pela sugestão do autor): assim, o que for para produção já está na forma final. Também antes do lançamento, a Yespack precisa de aviso de erro (Sentry), de uma restauração de backup comprovada e de um runbook.

**Aceite do roadmap:** uma loja de teste criada só com script e guia, sem tocar no código; um backup do RDS restaurado com sucesso.

## Objetivos

1. **Várias lojas numa EC2 só.** Cada loja é uma pasta em `stores/<slug>/`. O CDK, a imagem e o deploy leem as lojas dessas pastas. Criar uma loja não muda nenhum arquivo fora de `stores/<slug>/`.
2. **`infra/scripts/new-store <slug>`** cria essa pasta e os segredos da loja no SSM. O guia `docs/stores.md` explica os passos manuais.
3. **Sentry** no backend e na loja Next, só com erros, sem dados pessoais.
4. **Logs sem dados pessoais:** nenhum e-mail, CPF, telefone, endereço, token ou mensagem de erro crua de serviço externo nos logs.
5. **Restauração do backup** do RDS feita de verdade uma vez, com o passo a passo no runbook.
6. **`docs/runbook.md`:** deploy, rollback, restauração, rotação de segredos e nova loja.

## Fora do escopo

- Tudo o que é só da MakeCub: Stripe, frete do Reino Unido, GBP e VAT, e-mails em inglês, o app Next da loja, `packages/storefront-core` e as políticas do Reino Unido (Fase 7).
- A loja (site Next) de uma loja nova. A loja nova da 5b tem backend, admin e Store API; o site vem depois.
- Aumentar a EC2 de produção (decisão de custo do responsável, quando a segunda loja real chegar).
- As pendências menores da 5a que não tocam nestes arquivos.

## Não pode acontecer

- A Yespack de homologação fica fora do ar ou perde dados por causa da mudança. O `cdk diff` da Yespack não pode **substituir** nem apagar recurso (bucket, identidade do SES, parâmetros, instância, RDS).
- Dado pessoal chegar ao Sentry ou aos logs.
- Um deploy deixar uma loja numa versão e outra em outra sem avisar.
- Recurso temporário (EC2 ou RDS de teste) esquecido ligado.

## Restrições

- Conta `887970540108`, `us-east-1`, tag `project=facilecommerce`, perfil `facilecommerce`. Nada no FacilWork.
- `cdk deploy`, criação de recurso pago e conexão de serviço real (Sentry) só com aprovação do responsável.
- Segredos só no SSM (SecureString) e no Vercel, nunca no Git.
- O usuário de deploy não altera IAM: mudança na política `infra/iam/facilecommerce-deploy-policy.json` é aplicada pelo responsável.
- O `user data` da EC2 não reaplica numa instância que já existe. O que o servidor precisa saber de cada loja tem de vir da imagem (a configuração do servidor já vai nela, em `/opt/facile-host`), não do `facile-deploy` gravado no user data. Hoje o `facile-deploy` fixa `SSM_PREFIX=/facilecommerce/yespack/`: isso passa para o `deploy.sh`, que vem na imagem.

## Como é hoje

"yespack" está fixo em: `infra/cdk/bin/app.ts` (uma pilha), `store-stack.ts` (domínio `${slug}.com.br`), `shared-stack.ts` (grupo de logs `/facilecommerce/yespack`), `infra/host/compose.yml` (serviço `backend-yespack`, porta 9000), `infra/host/yespack.env`, `deploy.sh` (banco `fc_yespack`, `/health` na 9000), `Caddyfile` (domínios), `facile-deploy.sh` (prefixo do SSM), `init-secrets.sh`, o CI (`deploy-yespack`) e o script da Cloudflare (`ZONE = "yespack.com.br"`, um certificado de origem em `/facilecommerce/edge/origin-*`). Fora de produção, o backend liga o Mercado Pago, o Melhor Envio e o SES só quando configurados; **com `NODE_ENV=production` ele exige todos** (e o S3), em `apps/backend/src/lib/config/env.ts`. Os e-mails têm "Yespack", "Botucatu/SP" e o logo fixos em `apps/backend/src/lib/email/templates/layout.tsx`. Todo backend entraria no RDS com o usuário mestre.

## Abordagens consideradas

- **A. Um arquivo de deploy por loja** (escolhida pelo responsável). `stores/<slug>/deploy.json` descreve a loja; `compose.yml` e `Caddyfile` são gerados a partir das lojas. Nova loja é só uma pasta nova.
- **B. Blocos escritos à mão** nos arquivos de hoje, acrescentados pelo script. Menos mudança agora, mas cada loja muda arquivos do repositório (fere o aceite) e o script edita texto.
- **C. Uma EC2 por loja.** Isolamento total, mas US$ 15 a 20 por mês a mais por loja. Descartada: o responsável quer **compartilhar a EC2 para reduzir custo**.

## O desenho

### Descrição da loja

`stores/<slug>/` passa a ter:

- `profile.json` (já existe na Yespack): catálogo, região, moeda, frete.
- `deploy.json` (novo): `slug`; `zone` (zona da Cloudflare, ex. `yespack.com.br`); `domains.api` e `domains.admin`; `storefrontOrigins` (origens da loja para CORS, ex. `https://homolog.yespack.com.br`); `port` (porta local do backend, única); `database` (`fc_<slug>`); `memLimit` (ex. `1400m`); `emailDomain` (domínio do SES).
- `host.env` (move de `infra/host/yespack.env`): configuração não secreta do backend.
- Em `deploy.json`, `features`: o que a loja usa (`payments: "mercadopago" | null`, `shipping: "melhorenvio" | null`, `email: boolean`, `files: "s3" | "local"`). A validação de produção passa a exigir só as variáveis do que a loja declara; a Yespack declara tudo e continua tão estrita quanto hoje. `emailDomain` só é exigido com `email: true`.

Um validador (TypeScript, com testes) confere o `deploy.json` e recusa duas lojas com a mesma porta, banco ou domínio. O CDK, o gerador e o `new-store` usam o mesmo validador.

### CDK

`bin/app.ts` cria uma `StoreStack` para cada `stores/*/deploy.json`. A `StoreStack` lê domínios e origens do `deploy.json`, no lugar de `${slug}.com.br`. **Para a Yespack, o `cdk diff` só pode mostrar mudanças sem substituição**; os nomes e IDs lógicos atuais ficam.

Grupo de logs: a Yespack continua em `/facilecommerce/yespack`; cada loja nova ganha `/facilecommerce/<slug>`, criado na sua pilha. Caddy e Redis continuam onde estão (decisão do autor: mudar o grupo deles não traz ganho agora).

### Marca nos e-mails

Nome da loja, cidade e logo dos e-mails saem do `profile.json` (a Yespack fica igual, com teste comparando o HTML). Os textos continuam em português; o inglês da MakeCub é da Fase 7.

### Usuário de banco por loja (decisão do responsável, 2027-01-01)

Cada loja tem um usuário próprio (`fc_<slug>_app`), dono só do seu banco `fc_<slug>`, sem acesso aos bancos das outras; `CONNECT` do público revogado em cada banco. A senha fica no Secrets Manager (`facilecommerce/db/<slug>`). O `deploy.sh` usa o mestre só para criar banco e usuário e, na primeira vez, passar o banco existente e os seus objetos para o novo dono (`REASSIGN OWNED`/`ALTER ... OWNER`); backend, migrations e seed rodam com o usuário da loja. Para a Yespack, a passagem é feita uma vez na homologação e testada antes (no Postgres local e no CI). A pendência da Fase 6 "usuário de banco só da loja" sai do roadmap.

### Imagem e deploy

- **Na construção da imagem**, um gerador (TypeScript, testado) lê `stores/*/deploy.json` e grava em `/opt/facile-host` o `compose.yml` (um serviço `backend-<slug>` por loja, com `mem_limit`, porta em `127.0.0.1:<port>`, `env_file` `<slug>.env` e stream de log `backend-<slug>` no grupo da loja) e o `Caddyfile` (um par de blocos api/admin por loja, com o mesmo `origin_guard` e as mesmas regras de caminho de hoje). O gerador para a Yespack produz o mesmo efeito dos arquivos de hoje (há teste comparando).
- **`deploy.sh`**, para cada loja: lê `/facilecommerce/<slug>/*` do SSM, grava `<slug>.env`, cria o banco `fc_<slug>` se faltar, roda migrations e seed. Depois sobe tudo e espera o `/health` de **cada** loja na sua porta.
- **Uma release vale para todas as lojas.** Se uma loja falhar, o deploy inteiro volta à release anterior (decisão do autor: evita lojas em versões diferentes). A mensagem de erro diz qual loja falhou.
- O `facile-deploy` do user data continua chamando o `deploy.sh` da release; o prefixo do SSM sai dele e passa para o `deploy.sh`. A instância atual não precisa ser recriada.
- O CI continua com um deploy só (grupo de concorrência renomeado para `deploy`).

### Certificado de origem e Cloudflare

O certificado de origem da Cloudflare é **por zona**, não por loja: duas lojas na mesma zona usam o mesmo. Uma zona nova tem o seu em `/facilecommerce/edge/<zona>/origin-cert` e `origin-key`; a zona `yespack.com.br` continua nos caminhos atuais (`/facilecommerce/edge/origin-*`). Numa zona que já existe, o script da Cloudflare acrescenta os registros, o Access e os nomes no certificado da loja nova sem apagar nem sobrescrever os da Yespack (o certificado é reemitido com os nomes a mais). O segredo `x-facile-origin-auth` continua um só para o servidor.

O script da Cloudflare ganha `--store <slug>` e lê a zona e os domínios do `deploy.json`; sem `--store`, vale `yespack` (o comando de hoje continua funcionando).

### `new-store`

`infra/scripts/new-store <slug> --zone <zona> --api <host> --admin <host> --storefront <origem>`:

1. Cria `stores/<slug>/` com `deploy.json` (próxima porta e banco livres), `host.env` e um `profile.json` mínimo a partir de um modelo, para editar.
2. Gera `JWT_SECRET`, `COOKIE_SECRET` e `STORE_SERVER_SECRET` no SSM em `/facilecommerce/<slug>/` (o `init-secrets.sh` passa a aceitar o slug).
3. Não cria nada pago nem chama a Cloudflare: imprime os próximos passos do `docs/stores.md` (commit da pasta, `cdk deploy FacileStore-<slug>`, script da Cloudflare com `--store`, push para o deploy, criar o usuário do admin).

### Sentry

- Sentry em nuvem, plano grátis. Um projeto para o backend e um para a loja Yespack; a etiqueta `environment` separa homologação e produção. O responsável cria a conta; o DSN vai para `/facilecommerce/<slug>/SENTRY_DSN` e para as variáveis do Vercel.
- Só erros (`tracesSampleRate: 0`), `sendDefaultPii: false`, sem corpo, cookies ou cabeçalhos da requisição, sem IP. Um `beforeSend` comum apaga e-mail, CPF/CNPJ, telefone, CEP e endereço e tira parâmetros de URL. Há teste do filtro com um evento cheio de dados pessoais.
- Sem DSN, o Sentry fica desligado (desenvolvimento e CI).

### Logs sem dados pessoais

Uma função única para registrar erro de serviço externo (nome, código e status, nunca a mensagem crua), usada nos três lugares que a 3d deixou: `mercadopago-webhook.ts`, `sync-option-attributes.ts` e `recalculate-wholesale-on-price-change.ts`. Um levantamento nas chamadas ao `logger` do backend procura e-mail, documento, telefone e endereço; o que achar é corrigido nesta fase.

### Restauração do backup

Restauração do RDS para um momento anterior (point-in-time) numa instância temporária `facilecommerce-restore-<data>`, na mesma VPC e sub-rede isolada. Conferência pela EC2 (via SSM): o banco `fc_yespack` restaurado tem os pedidos e as tabelas esperados. Depois a instância temporária é apagada, sem snapshot final. O usuário de deploy precisa de permissão para restaurar e apagar só instâncias `facilecommerce-restore-*`: a mudança na política vai no repositório e o responsável aplica. Tudo registrado no runbook.

### Runbook

`docs/runbook.md`: deploy e rollback (o `workflow_dispatch` com o SHA que já existe), restauração do backup, rotação de cada segredo (JWT, cookie, segredo da loja, segredo de origem, Mercado Pago, Melhor Envio, token da Cloudflare, senha do RDS e de cada usuário de loja no Secrets Manager), nova loja (aponta para `docs/stores.md`) e o que fazer quando um alarme dispara. O runbook aponta para `homologacao.md` em vez de repetir.

## Aceite

1. Uma loja `teste` criada com `new-store` e o `docs/stores.md`, sem mudar arquivo fora de `stores/teste/`; `/health`, Store API e admin dela respondem; a Yespack continua funcionando ao lado; depois a loja de teste é removida (passo também no guia).
   - **Onde (decisão do responsável, 2027-01-01):** na EC2 de homologação mesmo, sem máquina extra, em subdomínios do `yespack.com.br` (`teste-api.yespack.com.br` e `teste-admin.yespack.com.br`). Ainda não há clientes: uma queda curta da homologação é aceitável.
   - Para caber nos 2 GB da t4g.small, durante o teste as duas lojas rodam com `memLimit` e heap menores (valores no `deploy.json`, escolhidos por quem implementa). A loja `teste` tem `features` todas desligadas, arquivos locais e sem e-mail.
   - A remoção apaga a pilha `FacileStore-teste`, os registros e o Access na Cloudflare, os parâmetros `/facilecommerce/teste/*`, o banco `fc_teste` e o seu usuário.
2. O `cdk diff` da Yespack não substitui nem apaga nada.
3. Um erro forçado no backend e na loja aparece no Sentry, sem dado pessoal.
4. Backup restaurado numa instância temporária, conferido e apagado.
5. Runbook e guia revisados pelo responsável.
6. Suítes verdes (backend, store, ui, cdk, cloudflare, host) e CI verde.

## Deixado para quem implementa

Formato exato do `deploy.json` e do modelo de `profile.json`; onde fica o gerador (pacote em `infra/`); como o Dockerfile roda o gerador; a ordem das tarefas; os testes do `deploy.sh` com várias lojas.

## Perguntas em aberto

Nenhuma.
