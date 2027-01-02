# Mercado Pago em sandbox

Como ligar o pagamento pelo Mercado Pago (Checkout Pro, API de Orders) para testar. Nada aqui usa dinheiro de verdade.

**Na homologação** não há túnel: o webhook é `https://api.yespack.com.br/hooks/payment/mercadopago_mercadopago`, e o token e o segredo ficam no SSM, não num `.env` (passo 5 do [`homologacao.md`](homologacao.md)). Os usuários de teste (1), o que o checkout cobra (4), os cartões (5) e "O que esperar" valem nos dois ambientes. O túnel e o `.env` (2 e 3) são a alternativa para testar na máquina local.

Decisões: [spec da 3b](../superpowers/specs/2026-12-29-fase-3b-mercadopago-design.md).

## Depois de atualizar o código (banco que já existe)

Em `apps/backend`, com o `.env` já preenchido (passo 3):

```bash
pnpm medusa db:migrate   # cria unplaced_payment e backorder_hold e põe o quadro de marcas no topo do pedido
pnpm seed:demo           # liga o Mercado Pago à região "Brasil"
```

O `db:migrate` não roda o seed de novo: sem o `seed:demo`, a região de um banco antigo continua só com o pagamento de teste e o checkout não paga. Quem já salvou um layout pessoal da página do pedido continua com o dele: o quadro pode aparecer mais abaixo.

## 1. Usuários de teste

A API de Orders **recusa as credenciais `TEST-`**. No painel do Mercado Pago, na sua aplicação, em **Contas de teste**, crie dois usuários:

- um **vendedor**: entre no painel com ele e copie as credenciais **de produção** dele (`APP_USR-...`);
- um **comprador**: é com ele que você paga no checkout. Use uma janela anônima, para não entrar com a sua conta real.

## 2. Túnel (só na máquina local)

O Mercado Pago precisa alcançar o backend para mandar o webhook:

```bash
~/.local/bin/cloudflared tunnel --url http://localhost:9000
```

Copie a URL `https://....trycloudflare.com` que aparece. **Ela muda a cada vez**: atualize o painel a cada sessão. O túnel expõe o backend inteiro na internet, admin inclusive: deixe-o ligado só durante o teste (`Ctrl+C` no fim) e use uma senha forte no admin.

## 3. Webhook e variáveis (máquina local)

O painel guarda uma URL por aplicação: se a homologação já usa esta aplicação, o túnel toma o lugar dela. Crie outra aplicação para o teste local ou volte a URL (e o segredo no SSM, se mudar) no fim.

No painel do **vendedor de teste**, em **Webhooks** da aplicação:

- URL: `<túnel>/hooks/payment/mercadopago_mercadopago`
- evento: **Order (Mercado Pago)**
- salve e copie o **segredo** (a chave secreta de assinatura).

A loja não envia `notification_url` na cobrança (o campo não está documentado para a API de Orders): o webhook do painel é o único aviso.

Cole os valores em `apps/backend/.env` (nunca no Git):

| Variável | Valor |
|---|---|
| `MERCADOPAGO_ACCESS_TOKEN` | o `APP_USR-...` do vendedor de teste |
| `MERCADOPAGO_WEBHOOK_SECRET` | o segredo do webhook |
| `STORE_PUBLIC_URL` | o endereço da loja, **sem barra no fim** (local: `http://localhost:8100`) |
| `MERCADOPAGO_API_URL` | opcional; deixe vazio (só muda o endereço da API, os testes usam) |
| `MERCADOPAGO_RECONCILE_JOB` | opcional; deixe vazio. `off` desliga o job de reconciliação (os testes de integração usam) |

Com o token preenchido, o segredo e `STORE_PUBLIC_URL` são obrigatórios: sem eles o backend não sobe. Sem o token, o backend sobe sem o Mercado Pago (e a loja não consegue pagar). Em produção, as três são obrigatórias.

Depois de mudar o `.env`, reinicie o backend. Use a loja no mesmo endereço de `STORE_PUBLIC_URL`, senão o retorno não encontra o carrinho.

## 4. O que o checkout cobra

- PIX, válido por 1 dia (`P1D`).
- Cartão de crédito em até 12x.
- Sem boleto (`not_allowed_types: ["ticket"]`).
- 3DS só quando o Mercado Pago vê risco (`transaction_security`: `on_fraud_risk`, com `liability_shift: required`). Com o desafio, a Order fica em `action_required` até o comprador terminar, e o backend a trata como aberta.
- Na Order vão, para o antifraude: nome, sobrenome, CPF ou CNPJ e telefone do comprador (do checkout), a lista de produtos e quantidades na descrição do item, a data de cadastro de quem tem conta e o texto da fatura do perfil da loja (`mercadoPago.statementDescriptor`). O que falta ou não tem formato válido fica de fora, sem impedir o pagamento. O item é um só, com o total: o MP exige que a soma dos itens bata com o total.

**Parcelas sem juros** não saem do código: configure na conta do Mercado Pago, em **Seu negócio > Custos** / **Oferecer parcelas sem acréscimo** (caminho a confirmar no aceite, assim como se valem para o checkout da API de Orders).

## 5. Cartões de teste

| Bandeira | Número | CVV | Validade |
|---|---|---|---|
| Mastercard | 5480 8328 0103 3311 | 123 | 11/30 |
| Visa | 4235 6477 2802 5682 | 123 | 11/30 |

CPF: `12345678909`. O **nome do titular** escolhe o resultado:

| Nome | Resultado |
|---|---|
| `APRO` | aprovado |
| `OTHE` | recusado |
| `CONT` | fica pendente |

## O que esperar

O backend confere cada pagamento na API do Mercado Pago (o retorno do navegador não é prova) por três caminhos: o webhook, um job a cada 2 minutos e a consulta que a página de retorno faz. Aprovado, o carrinho vira pedido.

O job também acha uma Order paga cuja sessão o Medusa apagou (o total do carrinho mudou depois do pagamento): toda Order que entra numa sessão fica guardada por 48 horas. Esse pedido sai com a marca "Total divergente".

No admin:

- **Página do pedido**, quadro de marcas: "Acima do estoque — produzir", "Total divergente", "Pagamento em dobro", "Reembolso feito no Mercado Pago" e "Contestação no cartão" ([formato](../contratos/pedido-comprador.md#pagamento)).
- **Pagamentos sem pedido** (menu): pagamentos aprovados que não viraram pedido. O job tenta de novo a cada 30 minutos, por 48 horas. **Marcar como resolvido** para as tentativas automáticas do job, não mexe em dinheiro, mantém o carrinho bloqueado e não se desfaz.
- **Cancelar o pedido** (ou reembolsar) estorna pelo Mercado Pago. Nada é cancelado nem estornado sozinho.
- Reembolso feito no painel do MP e contestação só viram marca: o total reembolsado do Medusa não muda. O estorno que o próprio admin pediu volta como aviso do MP e não vira marca; só o valor além do que o Medusa registrou vira "Reembolso feito no Mercado Pago". Contestação sempre vira marca.
- Um "Pagamento sem pedido" de outra Order do mesmo carrinho, ainda paga quando o pedido nasce, vira "Pagamento em dobro" no pedido e sai da lista.

O cancelamento no admin só alcança o pagamento registrado no pedido. O excedente de um **pagamento em dobro**, a diferença paga a mais num **total divergente** e os **pagamentos sem pedido** se estornam no painel do Mercado Pago.
