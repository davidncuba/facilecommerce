# Fase 3b — Mercado Pago: plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** trocar o pagamento de teste da 3a pelo Mercado Pago (Checkout Pro, API de Orders, PIX e cartão). O pedido nasce na aprovação confirmada pela API, e o sistema nunca cancela nem estorna sozinho.

**Architecture:**
- **Provider:** `mercadopago` (`AbstractPaymentProvider`). Cria, consulta, cancela e estorna Orders do MP. O webhook chega pela rota do Medusa (`/hooks/payment/mercadopago_mercadopago`).
- **Uma função de reconciliação, chamada de três lugares:** um subscriber do evento `payment.webhook_received`, um job a cada 2 min e uma rota da loja chamada pela página de retorno. Ela sempre consulta a Order no MP e conclui o carrinho, sob uma trava por carrinho.
- **Marcas e registros:** a reconciliação marca o pedido em `order.metadata.payment_flags`. Pagamentos que não viram pedido vão para um módulo pequeno, `payment-incidents`.
- **Loja:** redireciona para o `checkout_url` e acompanha a volta em `/checkout/retorno`.

**Tech Stack:** Medusa 2.25.5 (módulos, workflows do core, locking, jobs, admin SDK), Next.js da loja `apps/store-yespack`, Jest (unit, `integration:http`, `integration:modules`), `fetch` nativo do Node (sem SDK do MP).

**Spec:** `docs/superpowers/specs/2026-12-29-fase-3b-mercadopago-design.md`

## Global Constraints

- Nunca ler, imprimir ou buscar arquivos `.env*`. `.env.template` só ganha nomes de variáveis, sem valores. Nenhuma credencial no Git nem no log.
- Nada cancela nem estorna sozinho. Só três coisas devolvem dinheiro: o cancelamento do pedido ou um reembolso feito pelo dono no admin, e um estorno feito no painel do MP. Nenhum código chama `POST /v1/orders/{id}/refund` fora de `refundPayment`.
- O retorno do navegador nunca é prova: toda decisão vem de `GET /v1/orders/{id}`.
- PIX expira em `P1D`. Cartão com `max_installments: 12`. Boleto excluído: `not_allowed_types: ["ticket"]`. Parcelas sem juros não são enviadas: o dono configura na conta do MP.
- A comparação do total usa o valor-base pago (soma de `transactions.payments[].amount` dos pagamentos aprovados), sem juros de parcelamento, comparado em centavos.
- Textos da loja (exatos):
  - `AGUARDANDO_TITULO = "Aguardando pagamento"`;
  - `AGUARDANDO_TEXTO = "Seu pedido é confirmado assim que o PIX for pago. O código vale por 1 dia."`;
  - `CONFIRMANDO = "Pagamento recebido, estamos confirmando. Você pode fechar esta página: o pedido é confirmado assim que o Mercado Pago avisar."`;
  - `RECEBIDO = "Recebemos seu pagamento, vamos entrar em contato para confirmar o pedido."`.
- Rótulos das marcas no admin (exatos):
  - `acima_do_estoque` → "Acima do estoque — produzir";
  - `total_divergente` → "Total divergente";
  - `pagamento_em_dobro` → "Pagamento em dobro";
  - `reembolso_no_mp` → "Reembolso feito no Mercado Pago";
  - `contestacao` → "Contestação no cartão".
- Lista do admin: "Pagamentos sem pedido".
- O typecheck do backend passa também com `apps/backend/.medusa/types` movido para fora. Arquivos entram no stage pelo caminho. Não editar arquivos existentes de `packages/ui`.
- Portas: loja 8100, backend 9000, Redis 6380. Não tocar em contêineres `facilwork-*` nem na porta 8000.
- Testes não fazem rede real. A API do MP é simulada: um `fetch` injetado nos testes unitários e um servidor HTTP falso em `MERCADOPAGO_API_URL` nos de integração.

## Review Focus

1. **Webhook e página de retorno ao mesmo tempo para o mesmo carrinho:** um pedido só. É o teste `concurrent reconcile places one order` (Task 3).
2. **API do MP fora do ar (timeout ou 5xx) durante a reconciliação:**
   - a função lança, e o evento ou o job tenta de novo;
   - nenhum registro em "Pagamentos sem pedido" e nenhuma marca no carrinho.

   Teste `transient MP error leaves no incident` (Task 3).
3. **Carrinho alterado depois de criada a Order do MP:** a sessão antiga é apagada, a Order antiga é cancelada no MP, e uma Order paga nunca é cancelada. Teste `deletePayment cancels only unpaid orders` (Task 2).
4. **Totais com centavos de ponto flutuante:**
   - o carrinho de 123.4 vira `"123.40"`;
   - 0.1 + 0.2 contra 0.3 não diverge.

   Testes `formats amount with two decimals` e `compares totals in cents` (Task 1).
5. **Página de retorno sem cookie de carrinho** (outro aparelho ou cookie expirado): mostra `CONFIRMANDO` sem quebrar. Teste `retorno without cart shows confirming copy` (Task 5).

---

### Task 1: Cliente da API do MP, assinatura e estado da Order

**Files:**
- Create: `apps/backend/src/lib/mercadopago/client.ts`, `signature.ts`, `order-state.ts`, `build-order.ts`, `types.ts`
- Test: `apps/backend/src/lib/mercadopago/__tests__/client.unit.spec.ts`, `signature.unit.spec.ts`, `order-state.unit.spec.ts`, `build-order.unit.spec.ts`

**Interfaces:**
- Produces:
  - **`types.ts`:**
    - `MpOrder`: `{ id; status; status_detail; external_reference; total_amount: string; total_paid_amount?: string; checkout_url?: string; transactions?: { payments?: MpPayment[] } }`, com `MpPayment = { id; amount: string; paid_amount?: string; status; status_detail }`;
    - `MpCreateOrderBody`.
  - **`client.ts`:** `createMercadoPagoClient(opts: { accessToken: string; baseUrl?: string; timeoutMs?: number; fetch?: typeof fetch }): MercadoPagoClient` com:
    - `createOrder(body, idempotencyKey): Promise<MpOrder>`;
    - `getOrder(id): Promise<MpOrder>`;
    - `cancelOrder(id, idempotencyKey): Promise<MpOrder>`;
    - `refundOrder(id, idempotencyKey, partial?: { transactionId: string; amount: string }): Promise<MpOrder>`.

    Erros lançam `MercadoPagoError { status: number; code?: string; transient: boolean }`. `transient` é verdadeiro para timeout, erro de rede e 5xx.
  - **`signature.ts`:** `verifyWebhookSignature(input: { secret: string; signatureHeader?: string; requestId?: string; dataId?: string }): boolean`.
  - **`order-state.ts`:**
    - `isApproved(o)`;
    - `isOpen(o)` (status `created` ou `action_required`);
    - `sessionStatusFor(o): "pending" | "authorized" | "canceled" | "error"`;
    - `paidBaseCents(o): number`;
    - `toCents(value: number | string): number`;
    - `refundedState(o): "refunded" | "partially_refunded" | "charged_back" | null`.
  - **`build-order.ts`:** `buildCheckoutOrder(input: { cartId: string; amount: number; email: string; storeUrl: string }): MpCreateOrderBody`.

- [ ] **Step 1: Escrever os testes que falham**

`build-order.unit.spec.ts`:

```ts
it("formats amount with two decimals", () => {
  const body = buildCheckoutOrder({ cartId: "cart_01ABC", amount: 123.4, email: "a@b.com", storeUrl: "https://loja.test" })
  expect(body).toMatchObject({
    type: "online", processing_mode: "manual", capture_mode: "automatic_async",
    external_reference: "cart_01ABC", total_amount: "123.40", expiration_time: "P1D",
    payer: { email: "a@b.com" },
    items: [{ title: "Pedido Yespack", quantity: 1, unit_price: "123.40" }],
    config: {
      online: {
        success_url: "https://loja.test/checkout/retorno?resultado=aprovado",
        pending_url: "https://loja.test/checkout/retorno?resultado=pendente",
        failure_url: "https://loja.test/checkout/retorno?resultado=falha",
        auto_return: "all",
      },
      payment_method: { max_installments: 12, not_allowed_types: ["ticket"] },
    },
  })
  expect(JSON.stringify(body)).not.toContain("interest_free")
})
```

`order-state.unit.spec.ts`:
- `compares totals in cents`: `toCents(0.1 + 0.2) === toCents(0.3)` e `toCents("123.40") === 12340`.
- `isApproved` é verdadeiro só para `{ status: "processed", status_detail: "accredited" }`.
- `paidBaseCents` soma `amount` (não `paid_amount`) só dos pagamentos `processed`: `[{amount:"100.00",paid_amount:"112.00",status:"processed"},{amount:"5.00",status:"failed"}]` → `10000`.
- `sessionStatusFor`:
  - `created`/`action_required` → `"pending"`;
  - aprovado → `"authorized"`;
  - `canceled`/`expired` → `"canceled"`;
  - `failed` → `"error"`.
- `refundedState`:
  - `{status:"refunded"}` → `"refunded"`;
  - `{status:"processed",status_detail:"partially_refunded"}` → `"partially_refunded"`;
  - `{status:"charged_back"}` → `"charged_back"`.

`signature.unit.spec.ts`. Manifesto: `id:<data.id em minúsculas>;request-id:<x-request-id>;ts:<ts>;`, com HMAC-SHA256 em hex e cabeçalho `ts=<ts>,v1=<hex>`. O teste calcula o HMAC esperado com `crypto` e confere:
- o válido passa;
- `v1` alterado falha;
- `data.id` em maiúsculas no cabeçalho calculado com minúsculas passa;
- cabeçalho ausente, sem `ts` ou sem `v1` falha;
- `requestId` ausente falha;
- a comparação usa `timingSafeEqual` (tamanhos diferentes falham sem lançar).

`client.unit.spec.ts`, com `fetch` falso:
- `createOrder` faz `POST <base>/v1/orders` com `Authorization: Bearer <token>` e `X-Idempotency-Key`;
- `refundOrder` sem `partial` manda corpo vazio para `/v1/orders/{id}/refund`;
- com `partial`, manda `{"transactions":[{"id":"PAY1","amount":"24.50"}]}`;
- `cancelOrder` → `/v1/orders/{id}/cancel`;
- 500 → `MercadoPagoError` com `transient: true`;
- 409 com `{ code: "cannot_cancel_order" }` → `transient: false` e `code` preenchido;
- timeout (fetch que nunca resolve, `timeoutMs: 10`) → `transient: true`;
- a mensagem do erro nunca contém o token.

- [ ] **Step 2: Rodar e ver falhar.** `cd apps/backend && TEST_TYPE=unit npx jest src/lib/mercadopago` → FAIL (módulos inexistentes).
- [ ] **Step 3: Implementar os cinco arquivos.** `baseUrl` padrão `https://api.mercadopago.com`; `timeoutMs` padrão 10000 via `AbortController`. Sem dependências novas.
- [ ] **Step 4: Rodar e ver passar.** Mesmo comando → PASS.
- [ ] **Step 5: Commit.** `git add apps/backend/src/lib/mercadopago && git commit -m "feat(pagamento): cliente da API de Orders do Mercado Pago e assinatura do webhook"`

### Task 2: Provider `mercadopago`, variáveis de ambiente e região

**Files:**
- Create: `apps/backend/src/modules/mercadopago-payment/index.ts`, `service.ts`
- Modify:
  - `apps/backend/src/lib/config/env.ts`, `apps/backend/src/lib/config/modules.ts`;
  - `apps/backend/src/lib/seed/seed-store.ts` (região: providers);
  - `apps/backend/.env.template` (só nomes; editar com Edit, sem ler o arquivo com outras ferramentas);
  - `apps/backend/integration-tests/test-env.js`.
- Test:
  - `apps/backend/src/modules/mercadopago-payment/__tests__/service.unit.spec.ts`;
  - `apps/backend/src/lib/config/__tests__/` (os testes de env existentes, ampliados);
  - `apps/backend/integration-tests/http/seed-store.spec.ts` (ampliado).

**Interfaces:**
- Consumes: Task 1 inteira.
- Produces:
  - **Variáveis de ambiente:**
    - `MERCADOPAGO_ACCESS_TOKEN`, `MERCADOPAGO_WEBHOOK_SECRET`, `MERCADOPAGO_API_URL` (opcional) e `STORE_PUBLIC_URL`;
    - `AppEnv.mercadopago?: { accessToken; webhookSecret; apiUrl?; storeUrl }`;
    - com o token presente, o segredo e `STORE_PUBLIC_URL` passam a ser obrigatórios;
    - em produção, os quatro são obrigatórios, menos `MERCADOPAGO_API_URL`.
  - **Provider:** `MERCADOPAGO_PROVIDER_ID = "pp_mercadopago_mercadopago"`, exportado de `apps/backend/src/modules/mercadopago-payment/index.ts`. Identificador `mercadopago`, registrado com `id: "mercadopago"` no módulo `@medusajs/medusa/payment`, só quando `env.mercadopago` existe.
  - **`data` da sessão:** `{ mp_order_id: string; checkout_url: string; amount: string; cart_id: string }`.
  - **Entrada do `initiatePayment`:** `data: { email: string; cart_id: string; mp_order_id?: string }`. Com `mp_order_id`, adota a Order existente (usado pela Task 3).

- [ ] **Step 1: Escrever os testes que falham** (`service.unit.spec.ts`, cliente falso injetado pelas opções `{ client }` só nos testes):
  - `initiatePayment creates order with session data`: cria com `buildCheckoutOrder`. A chave de idempotência é `data.session_id` quando houver. Devolve `{ id: mp.id, data: { mp_order_id, checkout_url, amount: "123.40", cart_id } }`.
  - `initiatePayment adopts existing order`: com `data.mp_order_id`, chama só `getOrder`.
  - `initiatePayment rejects non-BRL`: `currency_code: "usd"` lança.
  - `authorizePayment` devolve `status: "authorized"` com a Order aprovada e `"pending"` com `action_required`.
  - `capturePayment` não chama o cliente.
  - `deletePayment cancels only unpaid orders`: cancela com `created`. Não chama `cancelOrder` nem `refundOrder` com a Order aprovada.
  - `cancelPayment` segue a mesma regra.
  - `refundPayment`:
    - com o valor igual ao pago, faz o estorno total (sem `partial`);
    - com um valor menor, faz o parcial com o `id` do primeiro pagamento `processed` e o valor com duas casas.
  - `updatePayment` com valor diferente cancela a Order antiga (se aberta) e cria uma nova. Com o mesmo valor, não chama nada.
  - `getWebhookActionAndData` devolve sempre `{ action: "not_supported" }` e não chama o cliente. A reconciliação (Task 3) é o único caminho.

  Teste de env:
  - token sem segredo → `EnvError` citando `MERCADOPAGO_WEBHOOK_SECRET`;
  - produção sem token → erro;
  - desenvolvimento sem nada → `mercadopago` indefinido.

  `seed-store.spec.ts`:
  - com o MP configurado, a região tem `pp_mercadopago_mercadopago`;
  - em `NODE_ENV=production` a região não tem `pp_system_default`;
  - rodar o seed de novo não duplica.
- [ ] **Step 2: Rodar e ver falhar.** `TEST_TYPE=unit npx jest src/modules/mercadopago-payment src/lib/config` → FAIL.
- [ ] **Step 3: Implementar** o provider, o registro em `buildModules`, a env e o seed:
  - **Seed:** liga o provider do MP à região quando configurado, inclusive numa região já existente. Desliga `pp_system_default` só em produção. Em dev e teste ele fica, porque os testes da 3a o usam e a loja não o oferece.
  - **`test-env.js`:**
    - `MERCADOPAGO_ACCESS_TOKEN=test-only-mp-token`;
    - `MERCADOPAGO_WEBHOOK_SECRET=test-only-mp-secret`;
    - `MERCADOPAGO_API_URL=http://127.0.0.1:9877`;
    - `STORE_PUBLIC_URL=http://localhost:8100`.
  - **`.env.template`:** os quatro nomes com valor vazio e um comentário de uma linha. O token é o de produção do usuário de teste vendedor (a API de Orders não aceita `TEST-`).
- [ ] **Step 4: Rodar e ver passar.** O comando unit acima, mais `TEST_TYPE=integration:http npx jest integration-tests/http/seed-store.spec.ts integration-tests/http/checkout-buyer.spec.ts --runInBand`, mais o typecheck com e sem `.medusa/types` → PASS.
- [ ] **Step 5: Commit.** `feat(pagamento): provider mercadopago no Medusa`

### Task 3: Reconciliação — pedido na aprovação, idempotência e trava

**Files:**
- Create:
  - `apps/backend/src/lib/mercadopago/reconcile.ts`;
  - `apps/backend/src/subscribers/mercadopago-webhook.ts`;
  - `apps/backend/src/jobs/reconcile-mercadopago.ts`;
  - `apps/backend/src/api/store/mercadopago/carts/[id]/sync/route.ts`;
  - `apps/backend/integration-tests/helpers/fake-mercadopago.ts`.
- Modify: `apps/backend/src/api/middlewares.ts` (rate limit da rota de sync: 20 por IP a cada minuto, reutilizando `lib/rate-limit.ts`).
- Test: `apps/backend/integration-tests/http/mercadopago-reconcile.spec.ts`

**Interfaces:**
- Consumes: Task 1, Task 2 (`MERCADOPAGO_PROVIDER_ID`, `data` da sessão, adoção por `mp_order_id`).
- Produces:
  - `reconcileMercadoPagoOrder(container: MedusaContainer, mpOrderId: string): Promise<ReconcileOutcome>`, com `ReconcileOutcome = { kind: "waiting" | "ignored" | "placed" | "already_placed" | "double_payment" | "unplaced" | "refund_noted"; order_id?: string }`.
  - Pontos de extensão da Task 4: `notePaymentFlag(container, orderId, flag: PaymentFlag)` e `recordUnplaced(container, input)`, chamado no `catch` da conclusão.
  - **Rota de sync:** `POST /store/mercadopago/carts/:id/sync` → `{ state: "placed"; order_id } | { state: "waiting"; checkout_url?: string } | { state: "received" } | { state: "none" }`.

Fluxo de `reconcileMercadoPagoOrder` (é o que a spec não determina):
1. `getOrder(mpOrderId)` (erro transitório: lança). `cartId = external_reference`.
2. Trava `mercadopago:<cartId>` pelo módulo de locking (`execute`, timeout 30 s). Não usar a chave do próprio carrinho: o `completeCartWorkflow` já trava por ela.
3. Estado de reembolso ou contestação → Task 4 (`refund_noted`). Não aprovado → `waiting` (aberta) ou `ignored`.
4. Carrinho já concluído:
   - se a sessão do pedido tem esse `mp_order_id` → `already_placed`;
   - senão → Task 4 (`double_payment`).
5. Sem sessão viva com esse `mp_order_id`: `createPaymentSessionsWorkflow` com `provider_id` do MP e `data: { mp_order_id, email: cart.email, cart_id }`, ou seja, adota a Order.
6. `completeCartWorkflow(container).run({ input: { id: cartId } })`. O core autoriza a sessão pelo provider.
7. Depois de concluir: `capturePaymentWorkflow` no pagamento do pedido (o provider não chama o MP), para que cancelar o pedido no admin estorne. Resultado: `placed`.

- [ ] **Step 1: Escrever os testes que falham.** O servidor falso em `127.0.0.1:9877` guarda as Orders em memória, aceita `GET`, `POST cancel` e `POST refund` e registra cada chamada. Os testes montam o carrinho como `checkout-buyer.spec.ts` (região, comprador, endereço, frete de teste) e iniciam a sessão do MP pela Store API:
  - `approved order places one order`: com a Order aprovada, `POST /hooks/payment/mercadopago_mercadopago` (corpo `{type:"order",action:"order.processed",data:{id}}`, com `x-signature` válido) → o pedido existe (aguardar o atraso de 5 s do evento por polling, até 20 s). O total do pedido é igual ao do carrinho. O pagamento está capturado. O servidor falso não recebeu nenhum `refund`.
  - `repeated webhook keeps one order`: o mesmo webhook duas vezes → um pedido só.
  - `bad signature changes nothing`: `v1` errado → nenhum pedido depois do atraso, e um aviso no log.
  - `concurrent reconcile places one order`: `Promise.all` de duas chamadas a `reconcileMercadoPagoOrder` mais a rota de sync → um pedido só.
  - `pending order waits`: com `action_required`, a rota de sync devolve `waiting` com o `checkout_url`, e não há pedido.
  - `transient MP error leaves no incident`: o falso devolve 503 no `GET` → a função lança, não há pedido, e o carrinho não ganha `metadata.payment_received`.
  - `job reconciles missed webhook`: sem webhook, rodar o handler do job → pedido criado.
  - `admin cancel refunds in MP`: cancelar o pedido pela Admin API → o falso recebeu um `refund` total.
- [ ] **Step 2: Rodar e ver falhar.** `TEST_TYPE=integration:http npx jest integration-tests/http/mercadopago-reconcile.spec.ts --runInBand` → FAIL.
- [ ] **Step 3: Implementar** a reconciliação, o subscriber, o job e a rota:
  - **Subscriber** (`payment.webhook_received`): só age com `provider === "mercadopago_mercadopago"`. Confere a assinatura com o `x-signature` e o `x-request-id` dos `headers` do evento e o `data.id` do corpo. Inválida: `logger.warn` sem o corpo e retorno. Válida: chama a reconciliação. Um erro transitório relança, e o event bus tenta de novo.
  - **Job:** a cada 2 min (`*/2 * * * *`). Sessões do provider do MP com status `pending`, criadas nas últimas 48 h, com o carrinho não concluído, no máximo 50 por rodada.
  - **Rota de sync:** acha a sessão viva do MP do carrinho e reconcilia o `mp_order_id` dela. Também responde `placed` quando o carrinho já virou pedido e `received` quando `cart.metadata.payment_received` existe.
- [ ] **Step 4: Rodar e ver passar.** O comando acima → PASS. Rodar também `checkout-buyer.spec.ts` e `cart-quantity.spec.ts`.
- [ ] **Step 5: Commit.** `feat(pagamento): pedido criado na aprovação do Mercado Pago`

### Task 4: Pagou, vira pedido — marcas, pagamentos sem pedido e bloqueio do carrinho

**Files:**
- Create:
  - `apps/backend/src/modules/payment-incidents/` (`index.ts`, `service.ts`, `models/unplaced-payment.ts`, `migrations/`);
  - `apps/backend/src/lib/mercadopago/flags.ts`;
  - `apps/backend/src/lib/mercadopago/over-stock.ts`.
- Modify:
  - `apps/backend/src/lib/mercadopago/reconcile.ts`;
  - `apps/backend/src/lib/config/modules.ts` (módulo em `customModules`);
  - `apps/backend/src/api/middlewares.ts` (bloqueio).
- Test: `apps/backend/integration-tests/http/mercadopago-flags.spec.ts`, `apps/backend/src/modules/payment-incidents/__tests__/service.spec.ts`

**Interfaces:**
- Consumes: Task 3 (`reconcileMercadoPagoOrder` e os pontos de extensão).
- Produces:
  - **`PaymentFlag`:** `{ type: "acima_do_estoque" | "total_divergente" | "pagamento_em_dobro" | "reembolso_no_mp" | "contestacao"; mp_order_id: string; detail: Record<string, unknown>; at: string }`, guardado em `order.metadata.payment_flags: PaymentFlag[]`. A deduplicação usa `type + mp_order_id + JSON(detail)`.
  - **Módulo `payment-incidents`:**
    - chave `PAYMENT_INCIDENTS_MODULE = "payment_incidents"`;
    - modelo `unplaced_payment` `{ id, mp_order_id (único), cart_id, amount: bigNumber, reason: text, resolved_at: dateTime nullable }`.
  - **Carrinho:** `cart.metadata.payment_received = { mp_order_id, at }`.

- [ ] **Step 1: Escrever os testes que falham** (`mercadopago-flags.spec.ts`, mesmo servidor falso):
  - `divergent total places flagged order`: a Order aprovada tem valor-base R$ 10 abaixo do total do carrinho. A sessão é adotada (passo 5) e o pedido nasce. Ele leva `total_divergente` com `detail: { paid_cents, cart_cents }`. Nenhum `refund`.
  - `interest is not divergence`: `amount` igual ao total e `paid_amount` maior → sem marca.
  - `out of stock places flagged order`:
    - zerar o estoque do item depois de iniciada a sessão, então aprovar;
    - o pedido nasce com `acima_do_estoque` e `detail.items: [{ variant_id, sku, quantity, available }]`;
    - o `stocked − reserved` do item fica negativo;
    - `allow_backorder` da variante volta a `false`, também quando a conclusão falha;
    - um `POST /store/carts/:id/line-items` dessa variante em outro carrinho continua recusado.
  - `double payment flags existing order`: duas Orders aprovadas para o mesmo carrinho → um pedido. O pedido leva `pagamento_em_dobro` com o `mp_order_id` da segunda. Nenhum `refund`.
  - `unexpected error records unplaced payment`:
    - forçar a falha da conclusão (comprador inválido gravado direto no `metadata` do carrinho);
    - resultado `unplaced`;
    - uma linha em `unplaced_payment` com o motivo;
    - `cart.metadata.payment_received` preenchido;
    - repetir não duplica a linha;
    - nenhum `refund`.
  - `received cart refuses new payment session`: `POST /store/payment-collections/:id/payment-sessions` desse carrinho → 409 com a mensagem `RECEBIDO`.
  - `panel refund and chargeback are noted`:
    - a Order do pedido passa a `refunded` → marca `reembolso_no_mp` com o valor;
    - depois, `charged_back` → `contestacao`;
    - repetir o webhook não duplica;
    - nenhuma chamada ao MP além de `GET`.
- [ ] **Step 2: Rodar e ver falhar.** `TEST_TYPE=integration:http npx jest integration-tests/http/mercadopago-flags.spec.ts --runInBand` → FAIL.
- [ ] **Step 3: Implementar.**
  - **`over-stock.ts`:** acha as variantes do carrinho com disponibilidade (soma dos níveis de estoque `stocked − reserved` nos locais do canal de venda) menor que a quantidade. Liga `allow_backorder` só nelas (`updateProductVariantsWorkflow`), conclui e desliga num `finally`. A janela em que essas variantes aceitam encomenda dura o tempo da conclusão.
  - **Reembolso e contestação:** reflexo só como marca. Não criar registro de refund no Medusa, porque isso chamaria o `refundPayment` e um novo estorno no MP.
  - **Gerar a migração:** `npx medusa db:generate payment_incidents`.
- [ ] **Step 4: Rodar e ver passar.** O comando acima, `TEST_TYPE=integration:modules npx jest src/modules/payment-incidents` e os specs da Task 3 → PASS.
- [ ] **Step 5: Commit.** `feat(pagamento): pagou vira pedido, com marcas e pagamentos sem pedido`

### Task 5: Loja — pagar no Mercado Pago e página de retorno

**Files:**
- Modify:
  - `apps/store-yespack/src/modules/yespack/checkout/actions.ts`: `placeOrderAction` vira `payWithMercadoPagoAction`; some `TEST_PAYMENT_PROVIDER`.
  - O componente do botão final do checkout (o que hoje chama `placeOrderAction`; achar com `grep -rn placeOrderAction apps/store-yespack/src`). O texto do botão passa a "Pagar com Mercado Pago".
- Create:
  - `apps/store-yespack/src/app/(loja)/checkout/retorno/page.tsx`;
  - `apps/store-yespack/src/modules/yespack/checkout/payment-return.tsx` (cliente);
  - `apps/store-yespack/src/modules/yespack/checkout/payment-copy.ts`;
  - `apps/store-yespack/src/lib/data/mercadopago.ts` (server-only).
- Test: testes ao lado, no padrão da loja (`__tests__`).

**Interfaces:**
- Consumes: rota de sync da Task 3. `MERCADOPAGO_PROVIDER_ID = "pp_mercadopago_mercadopago"`: repetir a constante na loja, sem importar do backend.
- Produces:
  - `payWithMercadoPagoAction(): Promise<CheckoutActionResult>`: redireciona para o `checkout_url`;
  - `syncPaymentAction(): Promise<SyncState>`;
  - `SyncState = { state: "placed"; order_id } | { state: "waiting" } | { state: "received" } | { state: "none" }`.

- [ ] **Step 1: Escrever os testes que falham:**
  - `reuses live session with same amount`: sessão viva do MP com `amount === cart.total` → não chama `initiatePaymentSession` e redireciona para o `checkout_url` dela.
  - `new session when total changed`: sessão com outro valor → `initiatePaymentSession(cart, { provider_id: "pp_mercadopago_mercadopago", data: { email: cart.email, cart_id: cart.id } })` e redireciona para o novo `checkout_url`.
  - `completed cart goes to order`: mantém o comportamento da 3a (`dbda655`).
  - `received cart shows received copy`: um 409 da sessão → `{ ok: false, message: RECEBIDO }`.
  - **Página de retorno:**
    - `resultado=falha` → `redirect("/carrinho?error=payment_failed")`;
    - `aprovado` com sync `placed` → apaga o cookie do carrinho, grava `_yespack_last_order` (as funções da 3a) e `redirect` para `/pedido/<id>/confirmado`;
    - `pendente` → `AGUARDANDO_TITULO` e `AGUARDANDO_TEXTO`;
    - `received` → `RECEBIDO`.
  - `retorno without cart shows confirming copy`: sem cookie → `CONFIRMANDO`, sem erro.
  - **Polling do componente cliente** (timers falsos):
    - `aprovado`: a cada 3 s, até 60 s, e depois `CONFIRMANDO`;
    - `pendente`: a cada 10 s enquanto aberto;
    - `placed` navega para o pedido.
- [ ] **Step 2: Rodar e ver falhar.** `cd apps/store-yespack && npx jest src/modules/yespack/checkout src/app` → FAIL.
- [ ] **Step 3: Implementar.** `syncPaymentAction` repassa `x-forwarded-for` como `lib/yespack/client-ip.ts` já faz. A página continua bloqueada no robots, por estar em `/checkout`.
- [ ] **Step 4: Rodar e ver passar.** A suíte inteira da loja, mais `npm run build` da loja → PASS. O flake conhecido `quote-form`/`buy-box` pode exigir uma segunda rodada.
- [ ] **Step 5: Commit.** `feat(loja): pagamento pelo Mercado Pago e página de retorno`

### Task 6: Admin — quadro de marcas no pedido e "Pagamentos sem pedido"

**Files:**
- Create:
  - `apps/backend/src/admin/widgets/order-payment-flags-widget.tsx` (zona `order.details.before`);
  - `apps/backend/src/admin/routes/pagamentos-sem-pedido/page.tsx`;
  - `apps/backend/src/api/admin/pagamentos-sem-pedido/route.ts` (`GET`: abertos primeiro, depois resolvidos nos últimos 30 dias);
  - `apps/backend/src/api/admin/pagamentos-sem-pedido/[id]/resolver/route.ts` (`POST`: grava `resolved_at`).
- Test: `apps/backend/integration-tests/http/admin-unplaced-payments.spec.ts`

**Interfaces:**
- Consumes: Task 4 (`PaymentFlag`, módulo `payment_incidents`).
- Produces: nada consumido por outras tarefas.

- [ ] **Step 1: Escrever os testes que falham:**
  - `GET` sem login → 401;
  - com admin, lista `{ id, mp_order_id, cart_id, amount, reason, resolved_at }`;
  - `POST resolver` → `resolved_at` preenchido, e repetir mantém a primeira data;
  - um id inexistente → 404.
- [ ] **Step 2: Rodar e ver falhar.** `TEST_TYPE=integration:http npx jest integration-tests/http/admin-unplaced-payments.spec.ts --runInBand` → FAIL.
- [ ] **Step 3: Implementar** as rotas e as telas:
  - **Widget:** some sem marcas. Cada marca aparece com o rótulo exato (Global Constraints), a data, o `mp_order_id` e o detalhe legível: itens e quantidades, valores pago e do carrinho em R$. Destaque visual de alerta.
  - **Página da lista:** rótulo "Pagamentos sem pedido" no menu. Mostra a tabela e o botão "Marcar como resolvido", e explica numa linha que estorno ou produção se resolvem no painel do MP ou com o cliente.
- [ ] **Step 4: Rodar e ver passar.** O spec acima e o typecheck do backend → PASS. Conferir o admin no navegador (`localhost:9000/app`): um pedido marcado da Task 4 mostra o quadro.
- [ ] **Step 5: Commit.** `feat(admin): marcas de pagamento no pedido e pagamentos sem pedido`

### Task 7: Documentação e aceite no sandbox

**Files:**
- Modify:
  - `docs/contratos/pedido-comprador.md` (seção `payment_flags` e `payment_received`);
  - `docs/architecture.md`, `README.md` (como ligar o túnel e configurar o MP);
  - `docs/superpowers/plans/2026-12-28-roadmap-ate-producao.md` ("Feito: parte 3b" e pendências).
- Create: `docs/operacao/mercadopago-sandbox.md`

- [ ] **Step 1: Escrever `docs/operacao/mercadopago-sandbox.md`:**
  - usuários de teste (vendedor e comprador);
  - credenciais de produção do usuário de teste vendedor em `apps/backend/.env`;
  - `~/.local/bin/cloudflared tunnel --url http://localhost:9000`;
  - Webhooks no painel: URL `<túnel>/hooks/payment/mercadopago_mercadopago` e evento "Order (Mercado Pago)";
  - o segredo em `MERCADOPAGO_WEBHOOK_SECRET`;
  - cartões e nomes de titular (`APRO`, `OTHE`, `CONT`), CPF `12345678909`;
  - onde configurar as parcelas sem juros (caminho anotado no aceite).
- [ ] **Step 2: Atualizar o contrato, a arquitetura, o README e o roadmap.**
- [ ] **Step 3: Aceite (controlador com o responsável).** Os oito itens do Aceite da spec, a 390 px, com o túnel ligado só durante o aceite e desligado no fim. Também, uma vez:
  - `GET /v1/payment_methods` para confirmar que `ticket` é o boleto;
  - verificar se as parcelas sem juros configuradas no painel aparecem no Checkout Pro criado pela API de Orders. Se não aparecerem, registrar e levar ao responsável.
- [ ] **Step 4: Rodar todas as suítes** (store, ui, backend unit, `integration:modules`, `integration:http`), o typecheck com e sem `.medusa/types` e o build da loja → PASS.
- [ ] **Step 5: Commit.** `docs: operação do Mercado Pago em sandbox e aceite da 3b`

## Decisões do plano (para conferência)

- **`getWebhookActionAndData` sempre devolve `not_supported`.** A reconciliação própria é o único caminho que cria o pedido:
  - ela aplica as marcas, o pagamento em dobro e a divergência num só lugar, sob uma trava;
  - ela evita a compensação do core, que estornaria um pagamento capturado quando a conclusão falha.

  Custa repetir parte do `processPaymentWorkflow`.
- **O pagamento é capturado no Medusa só depois do pedido criado.** Antes disso, nenhuma compensação do core tem o que estornar. Cancelar o pedido no admin estorna pelo `refundPayment`.
- **`notification_url` não é enviado.** A documentação da API de Orders não traz esse campo. O webhook vem da configuração do painel.
- **O reembolso feito no painel do MP e a contestação viram marca, não registro de refund no Medusa.** Um registro de refund chamaria o MP de novo.
- **`pp_system_default` continua ligado à região em dev e teste.** Só sai em produção.
- **Falta de estoque:** liga `allow_backorder` nas variantes afetadas só durante a conclusão. A vitrine continua parando de vender sem estoque.
- **"Marcar como resolvido"** na lista de pagamentos sem pedido, para a lista não crescer para sempre.
