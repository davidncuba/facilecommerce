# Fase 3d — E-mails do pedido pelo SES Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** o cliente recebe "pedido confirmado", "pedido enviado" e "pedido cancelado" por e-mail, o dono recebe "pedido novo", e o admin mostra e reenvia os e-mails de cada pedido.

**Architecture:** um provider `ses` do Notification Module do Medusa envia pela API v2 do SES. Subscribers de `order.placed`, `shipment.created` e `order.canceled` montam a visão do pedido, renderizam modelos React Email e chamam `createNotifications` com `idempotency_key`; o próprio módulo guarda cada envio (status `success`/`failure`) e não repete o que já saiu. O CDK cria a identidade do domínio, o MAIL FROM e a permissão do papel da instância; o script da Cloudflare grava os registros de e-mail.

**Tech Stack:** Medusa 2.25.5 (Notification Module, subscribers, Admin SDK), `@aws-sdk/client-sesv2`, `@react-email/components` + `@react-email/render`, AWS CDK (`aws-cdk-lib/aws-ses`), script TypeScript da Cloudflare (`infra/cloudflare`), jest e vitest.

**Spec:** `docs/superpowers/specs/2026-12-31-fase-3d-emails-ses-design.md` (aprovado em 2026-12-31).

## Global Constraints

- Remetente `Yespack <pedidos@yespack.com.br>`; aviso ao dono para `contato@yespack.com.br`. Sem "Responder para".
- Estilo "limpo": logo colorido sobre fundo branco, linha `#0D843B` de 3 px sob o topo, verde só no quadro de prazo; fundo externo `#f3f4f6`, texto `#1E2B3A`, largura máxima 520 px. Sem botão "Ver o pedido".
- Assuntos, exatos: `Recebemos o seu pedido nº {display_id}`, `O seu pedido nº {display_id} foi enviado`, `O seu pedido nº {display_id} foi cancelado`, `Pedido novo nº {display_id} — {total em BRL}`.
- Rodapé, exato: `Dúvidas? É só responder este e-mail.` e `Yespack · Botucatu/SP`.
- Pagamento, exato: `Pago pelo Mercado Pago.` seguido de `Parcelamentos com juros aparecem na fatura do cartão.` (o pedido não guarda método nem parcelas).
- Cancelamento, exato: `Se houve cobrança, o valor será devolvido pelo Mercado Pago. No cartão, pode levar até duas faturas; no PIX, volta para a conta de origem.`
- Valores em BRL com `pt-BR` (`R$ 1.234,56`), como na loja. Prazo do e-mail = `FreightRecord.total_days` (com `production_days` e `carrier_days`) de `shipping_methods[].data.freight`; o frete mostrado é o `charged_price` (com honra, o valor cobrado); `free_shipping` mostra `grátis`.
- O destinatário do cliente é sempre `order.email`.
- `shipment.created` com `no_notification: true` não envia.
- Logs só com id do pedido e tipo do e-mail, nunca endereço nem nome.
- Uma falha de e-mail nunca desfaz nem bloqueia pedido, envio ou cancelamento.
- Nenhum `.env*` é lido, impresso ou buscado. Nada de chave de acesso da AWS: em produção o SDK usa o papel da instância.
- Em produção `SES_ENDPOINT` é recusado (como `MERCADOPAGO_API_URL`).
- Não editar arquivos existentes de `packages/ui`.
- O backend passa no `tsc` também com `apps/backend/.medusa/types` movido para fora (o CI não os tem).
- Subagentes não rodam `aws`, `cdk deploy`, `git push` nem chamadas reais à AWS, à Cloudflare ou ao Google.

## Review Focus

- Pedido com cupom e frete grátis ao mesmo tempo: o e-mail mostra desconto com o código e frete `R$ 0,00 grátis`, e o total bate com `order.total` (teste na Task 2).
- Pedido sem `FreightRecord` (pedido antigo, de antes da 3c, ou de entrega manual): o e-mail sai sem o quadro de prazo, sem quebrar (teste na Task 2).
- Evento `order.placed` entregue duas vezes ao mesmo tempo: sai um e-mail só (teste na Task 3).
- Envio com dois fulfillments no mesmo pedido: cada um tem o seu e-mail de envio, e o segundo não é barrado pelo primeiro (teste na Task 3).
- Endereço corrigido no reenvio com espaços ou maiúsculas, ou inválido: guardado aparado e em minúsculas; inválido é recusado com 400 e mensagem em português, sem enviar (teste na Task 4).

---

### Task 1: Provider SES, configuração e registro do módulo

**Files:**
- Create: `apps/backend/src/modules/ses-notification/index.ts`, `apps/backend/src/modules/ses-notification/service.ts`
- Create: `apps/backend/src/modules/ses-notification/__tests__/service.unit.spec.ts`
- Modify: `apps/backend/src/lib/config/env.ts`, `apps/backend/src/lib/config/modules.ts`
- Modify: `apps/backend/src/lib/config/__tests__/env.unit.spec.ts`, `apps/backend/src/lib/config/__tests__/modules.unit.spec.ts`
- Modify: `apps/backend/.env.template` (só nomes), `.github/workflows/ci.yml` (só se o job precisar de valores fictícios), `apps/backend/package.json` (`@aws-sdk/client-sesv2`)

**Interfaces:**
- Produces: `AppEnv.email: { from: string; ownerTo: string; region: string; configurationSet: string; endpoint?: string; adminUrl: string; backendUrl: string } | null`.
- Produces: provider id `ses` (resolve `./src/modules/ses-notification`, canal `email`). Sem `email`, o Notification Module é registrado com `@medusajs/medusa/notification-local`, id `local`, canal `email`.
- Produces: o provider recebe `ProviderSendNotificationDTO` com `content: { subject, html, text }` e devolve `{ id: MessageId }`. Erros: lança `SesSendError` com `retryable: boolean` e uma `reason` legível em português.

Variáveis (nomes fixos): `EMAIL_FROM`, `EMAIL_OWNER_TO`, `SES_REGION`, `SES_CONFIGURATION_SET`, `SES_ENDPOINT` (só testes), `ADMIN_PUBLIC_URL`, `BACKEND_PUBLIC_URL`. Com `EMAIL_FROM`, as cinco primeiras (menos `SES_ENDPOINT`) e as duas URLs são obrigatórias; em produção (fora do `FACILE_BUILD`) todas são obrigatórias, as URLs precisam ser `https://` e `SES_ENDPOINT` é recusado.

- [ ] **Step 1: Testes do `validateEnv`** em `env.unit.spec.ts`:
  - `sem EMAIL_FROM, email é null`;
  - `com EMAIL_FROM sem SES_REGION, lista "SES_REGION: é obrigatória com EMAIL_FROM"`;
  - `em produção sem EMAIL_FROM, lista "EMAIL_FROM: é obrigatória em produção"`;
  - `em produção, SES_ENDPOINT é recusado` (mensagem contém `SES_ENDPOINT`);
  - `em produção, ADMIN_PUBLIC_URL http:// é recusada`;
  - `URLs perdem a barra final` (`https://admin.yespack.com.br/` → `https://admin.yespack.com.br`).
- [ ] **Step 2: Testes do `buildModules`**: com `email`, o módulo `@medusajs/medusa/notification` tem o provider `ses` com `channels: ["email"]` e as opções `{ from, region, configurationSet, endpoint }`; sem, o provider `local` com `channels: ["email"]`.
- [ ] **Step 3: Testes do provider** (`service.unit.spec.ts`), com o `SESv2Client.send` simulado por injeção (opção interna de teste ou `jest.spyOn` no protótipo):
  - `envia com From, Destination, Subject, Html, Text e ConfigurationSetName` — o comando é `SendEmailCommand` com `FromEmailAddress: "Yespack <pedidos@yespack.com.br>"` quando `from` for `pedidos@yespack.com.br`, `Destination.ToAddresses: [to]`, `Content.Simple` com `Charset: "UTF-8"`;
  - `devolve o MessageId como id`;
  - `limite de envio (TooManyRequestsException, LimitExceededException) e erro de rede são retryable`;
  - `MessageRejected, MailFromDomainNotVerifiedException e destinatário suprimido não são retryable`, com `reason` em português (ex.: `"O SES recusou o e-mail: endereço inválido ou bloqueado."`);
  - `sem content.subject ou content.html lança erro não retryable` (o provider nunca monta conteúdo).
- [ ] **Step 4: Rodar e ver falhar.** `pnpm --filter @facilecommerce/backend test:unit -- ses-notification env modules` → FAIL.
- [ ] **Step 5: Implementar** `SesNotificationService extends AbstractNotificationProviderService` (`static identifier = "ses"`), o bloco `email` do `validateEnv` (mesmo padrão de `melhorEnvioIssues`/`mercadoPagoConfig`) e o módulo em `buildModules`. O cliente usa `region` e, se houver, `endpoint`; credenciais pela cadeia padrão do SDK.
- [ ] **Step 6: Rodar e ver passar.** Mesmo comando → PASS. `pnpm --filter @facilecommerce/backend exec tsc --noEmit` → sem erros.
- [ ] **Step 7: Commit.** `feat(backend): provider de e-mail pelo SES e configuração`

---

### Task 2: Visão do pedido, modelos React Email e logo

**Files:**
- Create: `apps/backend/src/lib/email/order-view.ts`, `apps/backend/src/lib/email/__tests__/order-view.unit.spec.ts`
- Create: `apps/backend/src/lib/email/templates/layout.tsx`, `order-confirmed.tsx`, `order-shipped.tsx`, `order-canceled.tsx`, `owner-new-order.tsx`
- Create: `apps/backend/src/lib/email/render.ts`, `apps/backend/src/lib/email/__tests__/render.unit.spec.ts`
- Create: `apps/backend/src/assets/email/yespack-logo.png` (gerado do `apps/store-yespack/public/brand/yespack-horizontal.svg`, 600 px de largura, fundo transparente; uma vez, com o `sharp` já instalado no monorepo; o comando usado vai na mensagem do commit)
- Create: `apps/backend/src/api/email/logo/route.ts` (GET público, `image/png`, `Cache-Control: public, max-age=86400`)
- Modify: `apps/backend/jest.config.js` (transformar `.tsx` com `jsx: { runtime: "automatic" }` e incluir `tsx` em `moduleFileExtensions` e nos `testMatch`), `apps/backend/package.json` (`@react-email/components`, `@react-email/render`)

**Interfaces:**
- Consumes: `FreightRecord` (`src/lib/melhorenvio/types.ts`), `PAYMENT_FLAG_LABELS` (`src/lib/mercadopago/flags.ts`), `AppEnv.email` (Task 1).
- Produces: `ORDER_EMAIL_FIELDS: string[]` (campos do `query.graph` de `order` que a visão precisa).
- Produces: `buildOrderEmailView(order): OrderEmailView` com `{ id, displayId, email, placedAt, items: { title, variant, quantity, unitPrice, total }[], subtotal, discount, promoCodes: string[], shipping: { name, carrier, amount, free } | null, total, freight: { productionDays, carrierDays, totalDays } | null, address: string | null, flags: string[] }` — valores em reais (`number`), `flags` com os rótulos de `PAYMENT_FLAG_LABELS` e `"Frete honrado"` quando `freight.honored`.
- Produces: `renderEmail(kind: EmailKind, input): Promise<{ subject: string; html: string; text: string }>` com `EmailKind = "order_confirmed" | "order_shipped" | "order_canceled" | "owner_new_order"`; `input` é `{ view, logoUrl }` mais `{ shipment: { carrier: string | null; trackingNumbers: string[]; trackingUrls: string[] } }` no envio e `{ adminOrderUrl }` no aviso ao dono.

- [ ] **Step 1: Testes da visão** (`order-view.unit.spec.ts`), com pedidos montados à mão:
  - `itens com quantidade, preço unitário e total da linha`;
  - `cupom e frete grátis juntos` → `discount: 20`, `promoCodes: ["BEMVINDO"]`, `shipping.amount: 0`, `shipping.free: true`, `total` igual a `order.total`;
  - `sem FreightRecord, freight e shipping.carrier ficam null sem lançar`;
  - `frete honrado entra em flags como "Frete honrado"` e usa `charged_price`;
  - `marcas da 3b viram rótulos` (`total_divergente` → `"Total divergente"`);
  - `endereço em uma linha` → `"Rua Exemplo, 100 — Centro — São Paulo/SP — 01310-100"` (número e bairro de `shipping_address.metadata`, como no checkout da 3a).
- [ ] **Step 2: Testes do render** (`render.unit.spec.ts`):
  - cada `kind` devolve o assunto exato das Global Constraints;
  - `order_confirmed`: HTML e texto têm cada item, `− R$ 20,00`, `R$ 0,00`, `grátis`, `R$ 390,00`, `até 10 dias úteis`, `3 de produção`, as duas frases de pagamento, o rodapé exato, a `<img>` com `logoUrl` e `alt="Yespack"`, e não têm `Ver o pedido`;
  - `order_confirmed` sem `freight` não tem `dias úteis`;
  - `order_shipped` com código e link mostra os dois; sem código mostra `O código de rastreio chega em breve.`;
  - `order_canceled` tem a frase exata do cancelamento;
  - `owner_new_order` tem o total, o e-mail do cliente, o link `adminOrderUrl` e cada marca de `flags`;
  - nenhum HTML tem `<svg`; todos têm `max-width:520px` e a cor `#0D843B`.
- [ ] **Step 3: Rodar e ver falhar.** `pnpm --filter @facilecommerce/backend test:unit -- email` → FAIL.
- [ ] **Step 4: Implementar** a visão, os modelos (`layout.tsx` com topo, corpo e rodapé; cada e-mail usa o layout) e `renderEmail` com `render()` do `@react-email/render` (HTML e `{ plainText: true }`). Gerar o PNG e a rota do logo.
- [ ] **Step 5: Rodar e ver passar.** Mesmo comando → PASS; `tsc --noEmit` sem erros.
- [ ] **Step 6: Commit.** `feat(backend): modelos dos e-mails do pedido e logo público`

---

### Task 3: Envio idempotente e subscribers

**Files:**
- Create: `apps/backend/src/lib/email/send-order-email.ts`
- Create: `apps/backend/src/subscribers/order-emails.ts` (`order.placed`), `apps/backend/src/subscribers/shipment-email.ts` (`shipment.created`), `apps/backend/src/subscribers/order-canceled-email.ts` (`order.canceled`)
- Create: `apps/backend/integration-tests/helpers/fake-ses.ts`, `apps/backend/integration-tests/http/order-emails.spec.ts`
- Modify: `apps/backend/integration-tests/test-env.js` (SES falso: `EMAIL_FROM`, `EMAIL_OWNER_TO`, `SES_REGION=us-east-1`, `SES_CONFIGURATION_SET=test`, `SES_ENDPOINT` do servidor falso, URLs `https://admin.test` e `https://api.test`, `AWS_ACCESS_KEY_ID`/`AWS_SECRET_ACCESS_KEY` fictícios; atribuição direta, como o MP)
- Modify: `apps/backend/src/lib/mercadopago/flags.ts` (`RESERVED_METADATA_KEYS` ganha `email_errors`)

**Interfaces:**
- Consumes: `renderEmail`, `buildOrderEmailView`, `ORDER_EMAIL_FIELDS` (Task 2); `AppEnv.email` (Task 1).
- Produces: `emailKey(kind: EmailKind, orderId: string, fulfillmentId?: string): string` — `order_confirmed:{orderId}`, `owner_new_order:{orderId}`, `order_canceled:{orderId}`, `order_shipped:{orderId}:{fulfillmentId}`.
- Produces: `sendOrderEmail(container, input: { kind: EmailKind; orderId: string; fulfillmentId?: string; resend?: boolean }): Promise<{ status: "sent" | "skipped" | "failed"; reason?: string }>`.
  - Trava do Locking Module com a chave do e-mail.
  - `createNotifications` com `to`, `channel: "email"`, `template: kind`, `resource_id: orderId`, `resource_type: "order"`, `content` renderizado, `data: { fulfillment_id }` quando houver, e `idempotency_key`: `emailKey(...)` no envio normal; `emailKey(...) + ":resend:" + Date.now()` no reenvio.
  - Uma notificação `success` com a mesma chave → `skipped`.
  - Falha: grava `order.metadata.email_errors[emailKey] = { reason, at }` e devolve `failed`; sucesso apaga a entrada. Erro `retryable` é relançado depois de gravado, para o evento tentar de novo.
  - Sem `AppEnv.email` (provider `local`), envia pelo `local` do mesmo jeito.

- [ ] **Step 1: Servidor falso** `fake-ses.ts`, no padrão de `fake-melhorenvio.ts`: aceita `POST /v2/email/outbound-emails`, guarda os corpos, devolve `{ MessageId }`; permite programar uma resposta de erro por destinatário (`MessageRejected` 400, `TooManyRequestsException` 429).
- [ ] **Step 2: Testes de integração** (`order-emails.spec.ts`), criando pedidos pelo fluxo já usado em `mercadopago-reconcile.spec.ts` ou com `createOrderWorkflow`:
  - `pedido criado manda a confirmação ao cliente e o aviso ao dono` — dois envios ao SES falso, para `order.email` e `contato@yespack.com.br`, com os assuntos exatos;
  - `o mesmo order.placed entregue duas vezes ao mesmo tempo manda um e-mail só` (duas chamadas simultâneas de `sendOrderEmail` com a mesma chave → um envio, uma notificação `success`);
  - `envio registrado manda "foi enviado" com o código de rastreio` (`createOrderShipmentWorkflow` com `labels: [{ tracking_number: "AB123456789BR", tracking_url: "https://rastreio.test/AB123456789BR", label_url: "" }]`);
  - `envio com no_notification não manda nada`;
  - `dois fulfillments do mesmo pedido mandam dois e-mails de envio`;
  - `cancelamento manda "foi cancelado"`;
  - `SES recusa o destinatário: o pedido existe, a notificação fica failure e email_errors guarda a razão` — o pedido nasce normalmente;
  - `logs não têm o e-mail do cliente` (espiar o logger e conferir que nenhuma linha contém o endereço).
- [ ] **Step 3: Rodar e ver falhar.** `pnpm --filter @facilecommerce/backend test:integration:http -- order-emails` → FAIL.
- [ ] **Step 4: Implementar** `sendOrderEmail`, `emailKey` e os três subscribers. Os subscribers só chamam `sendOrderEmail`, que nunca deixa a falha não-retryable subir. O de envio busca o pedido pelo vínculo `order`↔`fulfillment` (`query.graph` de `fulfillment` com `order.id`, `labels.*` e o nome do provider/opção para a transportadora) e respeita `no_notification`.
- [ ] **Step 5: Rodar e ver passar.** O mesmo comando, mais as suítes `test:integration:http` inteira (os testes da 3b e da 3c continuam verdes com o SES falso ligado) → PASS.
- [ ] **Step 6: Commit.** `feat(backend): e-mails do pedido nos eventos, sem repetição`

---

### Task 4: Quadro "E-mails" no admin, com reenviar e corrigir endereço

**Files:**
- Create: `apps/backend/src/api/admin/orders/[id]/emails/route.ts` (GET), `apps/backend/src/api/admin/orders/[id]/emails/resend/route.ts` (POST)
- Create: `apps/backend/src/admin/widgets/order-emails-widget.tsx`, `apps/backend/src/admin/lib/emails.ts`
- Modify: `apps/backend/src/api/middlewares.ts` (validação do corpo do POST)
- Create: `apps/backend/integration-tests/http/admin-order-emails.spec.ts`

**Interfaces:**
- Consumes: `sendOrderEmail`, `emailKey`, `EmailKind` (Tasks 2 e 3).
- Produces: `GET /admin/orders/:id/emails` → `{ email: string, emails: { kind: EmailKind; fulfillment_id: string | null; status: "sent" | "failed" | "pending" | "not_sent"; sent_at: string | null; reason: string | null; to: string | null }[] }`. Sempre traz uma linha `order_confirmed` e uma `owner_new_order`, uma `order_shipped` por fulfillment enviado e `order_canceled` quando o pedido estiver cancelado. O status vem da notificação mais recente com `resource_id` do pedido e aquele `template`/`fulfillment_id`; `reason` vem de `email_errors`.
- Produces: `POST /admin/orders/:id/emails/resend` com `{ kind: "order_confirmed" | "order_shipped" | "order_canceled"; fulfillment_id?: string; email?: string }` → `{ status, reason? }`. Com `email`: aparado, em minúsculas, validado (`z.email()`). Se for diferente do atual, grava `order.email` e acrescenta `{ from, to, at }` em `order.metadata.email_changes`. Depois chama `sendOrderEmail` com `resend: true`. `order_shipped` exige `fulfillment_id` do pedido. `owner_new_order` não é aceito.

- [ ] **Step 1: Testes de integração** (`admin-order-emails.spec.ts`), com o SES falso da Task 3 e um usuário admin autenticado:
  - `lista a confirmação enviada com a data e o aviso ao dono`;
  - `falha aparece como failed com a razão em português`;
  - `reenviar a confirmação manda de novo e a linha volta a sent`;
  - `reenviar com outro endereço grava o novo order.email, guarda o anterior em email_changes e envia para o novo`;
  - `endereço com espaços e maiúsculas é gravado aparado e em minúsculas`;
  - `endereço inválido → 400 com "Informe um e-mail válido." e nada é enviado`;
  - `order_shipped sem fulfillment_id ou com fulfillment de outro pedido → 400`;
  - `owner_new_order → 400`;
  - `sem login de admin → 401`.
- [ ] **Step 2: Rodar e ver falhar.** `pnpm --filter @facilecommerce/backend test:integration:http -- admin-order-emails` → FAIL.
- [ ] **Step 3: Implementar** as rotas e o widget `order.details.after`, no padrão de `order-freight-widget.tsx` e `admin/lib/queries.ts`:
  - uma linha por e-mail: nome em português (`Pedido confirmado`, `Pedido enviado`, `Pedido cancelado`, `Aviso de pedido novo`), um selo (`Enviado em dd/mm/aaaa hh:mm`, `Falhou`, `Enviando`, `Não enviado`) e a razão da falha;
  - um botão `Reenviar` nas linhas do cliente, que abre um campo com o e-mail atual para conferir ou corrigir e confirma com `Enviar`;
  - depois do envio, a lista é lida de novo.
- [ ] **Step 4: Rodar e ver passar.** Mesmo comando → PASS; `pnpm --filter @facilecommerce/backend exec medusa build` (via `pnpm exec`) termina sem erro.
- [ ] **Step 5: Commit.** `feat(backend): quadro E-mails no pedido, com reenviar e corrigir endereço`

---

### Task 5: SES no CDK

**Files:**
- Modify: `infra/cdk/lib/store-stack.ts`
- Modify: `infra/cdk/test/store-stack.test.ts`

**Interfaces:**
- Produces: saídas da stack `FacileStore-yespack`: `SesDkim1Name`/`SesDkim1Value`, `SesDkim2Name`/`SesDkim2Value` e `SesDkim3Name`/`SesDkim3Value` (CNAMEs do Easy DKIM), `SesMailFromDomain` (`envio.yespack.com.br`), `SesMailFromMx` (`feedback-smtp.us-east-1.amazonses.com`).
- Produces: parâmetros SSM `String` em `/facilecommerce/yespack/`: `EMAIL_FROM=pedidos@yespack.com.br`, `EMAIL_OWNER_TO=contato@yespack.com.br`, `SES_REGION` (região da stack), `SES_CONFIGURATION_SET`, `ADMIN_PUBLIC_URL=https://admin.yespack.com.br`, `BACKEND_PUBLIC_URL=https://api.yespack.com.br`. O `deploy.sh` já os leva ao `.env` do backend pelo caminho.

- [ ] **Step 1: Testes** (`store-stack.test.ts`, no estilo dos que existem):
  - há um `AWS::SES::EmailIdentity` `yespack.com.br` com DKIM ligado e `MailFromAttributes.MailFromDomain: "envio.yespack.com.br"` e `BehaviorOnMxFailure: "USE_DEFAULT_VALUE"`;
  - há um `AWS::SES::ConfigurationSet` com `SuppressionOptions.SuppressedReasons: ["BOUNCE", "COMPLAINT"]`, e a identidade o usa como padrão;
  - a política do papel da instância (`facilecommerce-yespack-email`) tem só `ses:SendEmail` e `ses:SendRawEmail`, nos ARNs da identidade e do configuration set, com a condição `StringEquals` `ses:FromAddress: "pedidos@yespack.com.br"`;
  - existem os seis parâmetros SSM com os valores acima e as sete saídas.
- [ ] **Step 2: Rodar e ver falhar.** `pnpm --filter @facilecommerce/infra-cdk test` → FAIL.
- [ ] **Step 3: Implementar** com `ses.EmailIdentity` (`Identity.domain`, `mailFromDomain`, `configurationSet`) e `ses.ConfigurationSet` (`suppressionReasons: BOUNCES_AND_COMPLAINTS`). A política fica na stack da loja, pelo nome do papel, como a `FilesAccess`.
- [ ] **Step 4: Rodar e ver passar.** Testes → PASS; `cdk synth` local sem erro (sem deploy).
- [ ] **Step 5: Commit.** `feat(infra): identidade do SES, MAIL FROM e permissão de envio`

---

### Task 6: Registros de e-mail no script da Cloudflare

**Files:**
- Modify: `infra/cloudflare/src/desired.ts`, `infra/cloudflare/src/plan.ts`, `infra/cloudflare/src/main.ts`, `infra/cloudflare/src/api.ts` (se a leitura do DNS filtrar tipos)
- Modify: `infra/cloudflare/test/plan.test.ts`, `infra/cloudflare/test/main.test.ts`

**Interfaces:**
- Consumes: as saídas da Task 5 (lidas do CloudFormation, como o `AppPublicIp`).
- Produces: `MailRecord = { type: "MX" | "TXT" | "CNAME"; name: string; content: string; priority?: number; match: "exact" | "spf" | "dmarc" }`, e `Desired.mail: MailRecord[]`. `desiredState` ganha `ses: { dkim: { name: string; value: string }[]; mailFrom: string; mailFromMx: string }` e `googleDkim: string | null`.

Registros desejados:
- os três CNAMEs do DKIM do SES (`proxied: false`);
- `MX envio.yespack.com.br → feedback-smtp.us-east-1.amazonses.com` (prioridade 10);
- `TXT envio.yespack.com.br → v=spf1 include:amazonses.com -all`;
- no raiz: `MX` do Google (`smtp.google.com`, prioridade 1), que substitui o MX nulo `0 .`;
- no raiz: `TXT v=spf1 include:_spf.google.com -all`, que substitui o TXT que começa com `v=spf1`;
- `TXT _dmarc.yespack.com.br → v=DMARC1; p=reject; rua=mailto:contato@yespack.com.br`, que substitui o TXT que começa com `v=DMARC1`;
- com `--google-dkim "<valor>"`, `TXT google._domainkey.yespack.com.br`.

O MX do Google só entra com `--workspace-ready`, que o responsável passa depois de criar o Workspace; sem ele, o plano mostra o MX como pendente e não o aplica.

- [ ] **Step 1: Testes** do `plan` e do `main`:
  - `cria os CNAMEs do DKIM do SES e o MAIL FROM`;
  - `troca o MX nulo pelo do Google só com workspace-ready`;
  - `troca o SPF -all do raiz pelo do Google sem tocar outros TXT do raiz` (um TXT `google-site-verification=...` fica);
  - `troca o DMARC e mantém p=reject`;
  - `sem --google-dkim, não cria google._domainkey`;
  - `nunca cria nem altera A/CNAME do raiz e do www`;
  - `rodar de novo com tudo certo não planeja nada`;
  - `dois TXT v=spf1 no raiz → erro pedindo para deixar um só`.
- [ ] **Step 2: Rodar e ver falhar.** `pnpm --filter @facilecommerce/infra-cloudflare test` → FAIL.
- [ ] **Step 3: Implementar.** Os registros entram no fluxo de plano e confirmação que já existe; o `describe` de cada ação mostra tipo, nome e conteúdo.
- [ ] **Step 4: Rodar e ver passar.** → PASS.
- [ ] **Step 5: Commit.** `feat(infra): registros de e-mail do SES e do Google no script da Cloudflare`

---

### Task 7: Documentação e suítes completas

**Files:**
- Modify: `docs/operacao/homologacao.md` (seção "E-mails": Workspace com `contato@` e o apelido `pedidos@`; DKIM do Google; `cdk deploy`; rodar o script da Cloudflare com `--workspace-ready` e `--google-dkim`; verificar os endereços de teste no SES; pedido de acesso de produção do SES; como conferir SPF, DKIM e DMARC nos cabeçalhos do Gmail)
- Create: `docs/contratos/emails.md` (os quatro e-mails, gatilhos, chaves de idempotência, `email_errors`, `email_changes`, as rotas do admin e o que a Fase 4 precisa fazer: registrar o envio com `no_notification: false`)
- Modify: `README.md` (variáveis novas), `docs/architecture.md` (módulo de notificação), roadmap (3d "Feito no código"; acesso de produção do SES no checklist da Fase 6)

- [ ] **Step 1: Escrever a documentação.**
- [ ] **Step 2: Suítes.** `pnpm --filter @facilecommerce/backend test:unit`, `test:integration:modules`, `test:integration:http`; `pnpm --filter @facilecommerce/store-yespack test`; `pnpm --filter @facilecommerce/ui test`; `pnpm typecheck`; `pnpm lint`; o `tsc` do backend com `.medusa/types` movido para fora; os testes do CDK e da Cloudflare. Tudo verde, e o lint sem erros novos.
- [ ] **Step 3: Commit.** `docs: e-mails do pedido (contrato, homologação e roadmap)`

---

### Task 8: Aceite na homologação (controlador com o responsável, depois do merge)

Não é de subagente. Depois do merge e do deploy:
1. `cdk deploy` da stack da loja (com aprovação do responsável).
2. O responsável cria o Workspace e roda o script da Cloudflare.
3. O responsável verifica no SES os endereços de teste.
4. Os itens 1 a 7 e 5b do "Aceite" da spec.
