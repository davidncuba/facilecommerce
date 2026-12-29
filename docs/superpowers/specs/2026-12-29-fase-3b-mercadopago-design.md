# Fase 3b — Pagamento pelo Mercado Pago (design)

Base: `YESPACK_PROJETO.md` §6, roadmap `docs/superpowers/plans/2026-12-28-roadmap-ate-producao.md` (Fase 3, parte 3b e os itens "Herdado da parte 3a") e a 3a já em `main` (`docs/superpowers/specs/2026-12-29-fase-3a-checkout-design.md`).

## Intenção e o porquê

A 3a deixou o checkout pronto com um pagamento de teste (`pp_system_default`), que aprova tudo. A 3b troca esse pagamento pelo Mercado Pago: o cliente paga por PIX ou cartão na página do Mercado Pago (Checkout Pro), e o pedido nasce quando o pagamento é aprovado. A Yespack produz sob demanda. Regra do responsável: "pagou pagou": um pagamento aprovado vira pedido, e o dono resolve por fora o que estiver fora do normal ("eu me viro e cancelo por fora"). Nada é cancelado nem estornado sozinho.

## Objetivos

- Um provider de pagamento próprio, `mercadopago`, dentro do Medusa, que usa a API de Orders do Mercado Pago no modo Checkout Pro (redirecionamento para `checkout_url`).
- PIX e cartão de crédito. Cartão em até 12x. Sem boleto.
- O pedido é criado só depois do pagamento aprovado, confirmado pela consulta à API do Mercado Pago. O retorno do navegador nunca é prova de pagamento.
- O pedido é criado mesmo quando o cliente não volta à loja (o caso comum do PIX).
- Webhook com assinatura conferida, seguido de consulta à API. Eventos repetidos ou fora de ordem não criam um segundo pedido nem mudam um estado final.
- Todos os estados testados no sandbox: aprovado, recusado, pendente (PIX aguardando), expirado, cancelado e reembolsado (o reembolso feito à mão no painel do MP).
- Cancelar um pedido no admin do Medusa estorna o pagamento pelo Mercado Pago (total ou parcial).
- Resolver as pendências da 3a para a 3b: a comparação do total e a corrida entre duas abas.

## Não objetivos (desta parte)

- Checkout Transparente / Bricks (cartão digitado na loja).
- Boleto.
- Frete real (3c), e-mails (3d) e a integração com o FacilWork (Fase 4).
- Contas de cliente.

## Anti-objetivos

- **Cancelar ou estornar sem o dono decidir.** O "estorno manual" do responsável é o cancelamento feito por ele no Medusa: só esse clique (ou um reembolso no admin, ou um estorno feito no painel do MP) devolve dinheiro. O sistema nunca cancela nem estorna sozinho, seja por falta de estoque, total divergente, erro ao criar o pedido ou pagamento em dobro.
- Um pagamento aprovado sem rastro: se o pedido não puder ser criado, o pagamento tem de aparecer para o dono.
- Um pedido criado a partir do retorno do navegador ou de dados do webhook sem consultar a API.
- Credenciais no Git, no log ou no navegador. O `access token` fica só no backend.
- Cobrança real: só credenciais de teste nesta fase.

## Restrições

- Medusa 2.25.5: o provider estende `AbstractPaymentProvider`. O webhook usa a rota do próprio Medusa, `/hooks/payment/<identifier>_<id>`, e `getWebhookActionAndData`. O `processPaymentWorkflow` do core autoriza a sessão e conclui o carrinho (`complete-cart-after-payment`) com trava por carrinho.
- Variáveis novas no backend (`apps/backend/.env`, editado pelo responsável; `.env.template` só com nomes e sem valores):
  - `MERCADOPAGO_ACCESS_TOKEN`;
  - `MERCADOPAGO_PUBLIC_KEY` (já existe; o Checkout Pro por redirecionamento não precisa dela, mas fica para os Bricks);
  - `MERCADOPAGO_WEBHOOK_SECRET`;
  - a URL pública do backend, para o `notification_url`;
  - a URL da loja, para as URLs de retorno.

  Os nomes das duas URLs ficam com o construtor; as duas entram no `validateEnv`. Em produção, todas são obrigatórias.
- Nos testes, o webhook chega por um túnel temporário (`cloudflared` quick tunnel, já instalado em `~/.local/bin/cloudflared`, ligado só durante os testes). A URL muda a cada vez: o painel do MP e o `.env` são atualizados a cada sessão. Em produção (Fase 5), a URL é fixa, na AWS.
- Nenhum `.env*` é lido, impresso ou buscado por agentes. O responsável cola os valores.
- Valores em BRL, calculados no servidor a partir do carrinho.

## Abordagens consideradas

- **A — Provider próprio no Medusa com a API de Orders (escolhida pelo responsável).** O webhook entra pelo caminho de pagamento do próprio Medusa, que já conclui o carrinho na aprovação e tem trava contra conclusão dupla. Custa escrever e testar o provider.
- **B — Plugin da comunidade.** Os plugins usam a API de Preferences, a antiga, e não há garantia de compatibilidade com o Medusa 2.25. Descartada.
- **C — Rotas próprias fora do módulo de pagamento.** Repetiria à mão o que o `processPaymentWorkflow` já faz (trava, autorização, conclusão). Descartada.

## O que foi decidido

### Regras de pagamento (responsável)

- PIX válido por 1 dia (o padrão do MP).
- Cartão de crédito em até 12x.
- Sem boleto: o pedido ao MP exclui o tipo boleto.
- **As parcelas sem juros mudam com o tempo** ("as vezes em 4 sem juros"). O código não fixa quantas são sem juros: o dono configura na conta do Mercado Pago. As fontes de integrações prontas apontam para "Seu negócio > Custos" / "Oferecer parcelas sem acréscimo". O caminho exato no painel é conferido com o responsável na primeira configuração e anotado na documentação. O código só limita o máximo a 12.

### Quando nasce o pedido (responsável)

- O pedido é criado quando o pagamento é aprovado (PIX pago ou cartão aprovado), não antes.
- PIX gerado e não pago: o carrinho continua carrinho. Expirado (1 dia) ou cancelado, nada é criado e o cliente pode tentar de novo.

### Cancelamento e estorno (responsável)

- O dono cancela o pedido no admin do Medusa: o provider pede o estorno ao Mercado Pago pela API, sem ir ao painel. O reembolso parcial feito no admin também vai ao MP.
- O estorno feito direto no painel do MP continua valendo: o webhook traz o reembolso, que aparece no pedido.
- A conclusão do carrinho, se falhar depois do pagamento, não estorna (a compensação automática do core fica desligada para este provider).

### Pagou, vira pedido (responsável: "pagou pagou eu me viro e cancelo por fora")

O pedido é criado com uma marca, num quadro destacado no admin (e num e-mail ao dono na 3d). O dono decide: produzir, falar com o cliente ou cancelar (o que estorna).

- **Estoque acabou entre o pagamento e a criação do pedido:** marca **"acima do estoque — produzir"**. O estoque no Medusa pode ficar negativo; o FacilWork reconcilia na Fase 4.
- **Total pago diferente do total do carrinho** (outra aba mudou o carrinho depois do clique em "Pagar"): marca **"total divergente"**, com o valor pago e o do carrinho.
- **Pagamento em dobro** (duas abas pagaram o mesmo carrinho): o primeiro cria o pedido; o segundo aparece no mesmo pedido com a marca **"pagamento em dobro"**, para o dono estornar o excedente.

Só quando o pedido não pode ser criado de jeito nenhum (erro inesperado): log e lista no admin **"Pagamentos sem pedido"**, com o ID do pagamento no MP, o valor, o carrinho e o erro. O dono estorna no painel do MP ou fala com o cliente. Nada é estornado sozinho.

### Comparação do total (pendência da 3a)

O valor enviado ao MP sai do total do carrinho no momento em que o cliente clica em "Pagar". Na aprovação, o valor pago confirmado pela API é comparado com o total do carrinho naquele momento:

- igual: o pedido é criado;
- diferente: o pedido é criado com a marca "total divergente" (acima).

Minha decisão: a comparação usa o valor-base da ordem no MP, não o valor com os juros de parcelamento pagos pelo cliente. Senão, todo cartão parcelado com juros pareceria divergente.

Na loja, a página de pagamento mostra o total que será cobrado. A loja não deixa o cliente pagar uma sessão criada com outro total: se o total mudou, uma nova sessão é criada antes do redirecionamento.

### Duas abas (pendência da 3a)

- Um carrinho tem no máximo uma ordem do MP ativa. Um segundo "Pagar" com a sessão viva e o mesmo total reaproveita o `checkout_url` existente em vez de criar outra cobrança.
- Minha decisão: quando o total muda e uma sessão nova é criada, a ordem antiga é cancelada no MP. Se ela for aprovada mesmo assim, conta como pagamento em dobro.
- Se as duas abas pagarem, vale a regra do pagamento em dobro (acima). Não há estorno automático.

### Webhook

- O responsável cadastra no painel do MP (Webhooks) a URL do túnel e o evento **Order**, e cola a chave secreta gerada em `MERCADOPAGO_WEBHOOK_SECRET`. A loja também manda o `notification_url` em cada ordem.
- Cada notificação: confere a assinatura `x-signature` com o segredo. Recusa ou ignora (com log) as que não batem. Depois consulta `GET /v1/orders/{id}` e decide pelo estado da consulta, nunca pelo corpo da notificação.
- Idempotente: repetir a mesma notificação, ou receber "pendente" depois de "aprovado", não muda nada.

### Retorno à loja

URLs de retorno do Checkout Pro:

- **Aprovado:** uma página de espera na loja. Ela confere se o carrinho virou pedido e vai para `/pedido/<id>/confirmado` (a página da 3a). Se o webhook ainda não chegou, espera um pouco. Se não chegar a tempo, mostra "Pagamento recebido, estamos confirmando" sem afirmar que o pedido existe.
- **Pendente (PIX gerado):** página "Aguardando pagamento", dizendo que o pedido é confirmado quando o PIX for pago, com prazo de 1 dia.
- **Recusado / falha:** `/carrinho?error=payment_failed`, que já existe.
- **Caiu em "Pagamentos sem pedido":** o cliente vê "Recebemos seu pagamento, vamos entrar em contato" e o carrinho não aceita um novo pagamento.

### Reembolso parcial e contestação (minha decisão)

- Reembolso parcial (no admin ou no painel do MP): aparece no pedido como valor reembolsado.
- Contestação no cartão (chargeback): quadro destacado no pedido, como as outras marcas. Nada é feito sozinho.

### Pagamento de teste da 3a

O `pp_system_default` sai da loja Yespack: a loja usa só o `mercadopago`. O provider de teste pode continuar nos testes automatizados do backend.

## Deixado para o construtor

- **Como criar o pedido apesar da falta de estoque.** O `completeCartWorkflow` reserva estoque e falha sem saldo (as variantes não aceitam encomenda, decisão da 2b: parar de vender sem estoque). O mecanismo é do construtor, desde que:
  - o pedido saia completo e marcado;
  - a vitrine continue parando de vender sem estoque;
  - nada seja estornado.
- Onde guardar "Pagamentos sem pedido" e as marcas do pedido, e a forma do quadro e da lista no admin (widget/rota). Minha sugestão: um registro pequeno e próprio, não só o log, para a lista sobreviver a reinícios.
- A conferência da assinatura para notificações que chegam pelo `notification_url` da ordem: confirmar na documentação do MP se elas levam `x-signature` igual às do painel. Se não levarem, a consulta à API continua sendo a prova.
- Nomes das variáveis de URL, o tempo de espera da página de retorno e as mensagens finais em português.
- O mapeamento exato dos estados da Order do MP para os estados de sessão do Medusa (`pending`, `authorized`, `captured`, `canceled`, `error`).
- Captura: a Order do MP no Checkout Pro é capturada na aprovação. O provider reporta o pagamento como capturado. O fluxo de webhook do core não tem ação de reembolso: refletir o reembolso feito no painel é código próprio.

## Riscos registrados

- O túnel `trycloudflare` muda de URL a cada vez e fica aberto enquanto ligado. Só fica ligado durante os testes, e o webhook só age depois da assinatura e da consulta à API.
- Antes de produção: credenciais de produção, URL fixa na AWS (Fase 5, trazida para logo depois da 3b por decisão do responsável) e a revisão das parcelas sem juros no painel.

## Aceite

No sandbox, com contas de teste do MP (vendedor e comprador), pela loja em 390 px:

1. Cartão aprovado (titular `APRO`): o pedido é criado, o total do pedido bate com o carrinho e a página de confirmação abre.
2. Cartão recusado (titular `OTHE`): volta a `/carrinho?error=payment_failed` e não há pedido.
3. PIX gerado e não pago: página "Aguardando pagamento" e nenhum pedido. O pedido aparece quando o PIX de teste é pago, mesmo com o navegador fechado. Expirado ou cancelado, nada é criado. Minha decisão: se o sandbox não deixar pagar PIX de teste pelo Checkout Pro, este item vale com a resposta do MP simulada nos testes automáticos. Nunca com cobrança real.
4. O mesmo webhook enviado duas vezes não cria um segundo pedido. Uma assinatura errada não muda nada.
5. Total alterado em outra aba depois do clique em "Pagar": o pedido é criado com a marca "total divergente" e não há estorno.
6. Estoque zerado entre o clique e a aprovação: o pedido é criado com a marca "acima do estoque — produzir" visível no admin.
7. Cancelar o pedido no admin estorna no MP; um estorno feito no painel do MP aparece como reembolsado no admin.
8. Testes automatizados cobrem o provider (sem rede, API do MP simulada), a assinatura, a idempotência, o pagamento em dobro e os casos 5 a 7. Todas as suítes e o typecheck passam, inclusive o typecheck sem `.medusa/types`.
