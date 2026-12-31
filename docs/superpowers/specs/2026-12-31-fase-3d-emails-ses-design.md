# Fase 3d — E-mails do pedido pelo Amazon SES (design)

Base: `YESPACK_PROJETO.md` ("Confirmação de compra e rastreio por e-mail"), roadmap `docs/superpowers/plans/2026-12-28-roadmap-ate-producao.md` (Fase 3, parte 3d), as fases 3b (Mercado Pago), 3c (frete) e 5a (homologação na AWS) já em `main`.

## Intenção e o porquê

O comprador da Yespack é um visitante sem conta. Hoje ele só vê o pedido na página de confirmação, no navegador em que comprou. A 3d manda por e-mail o que ele precisa guardar (o pedido confirmado, o envio com rastreio e um eventual cancelamento) e avisa o dono a cada pedido novo. As respostas do cliente chegam à caixa da loja.

## Objetivos

- Três e-mails para o cliente, em português, no estilo "limpo" escolhido pelo responsável (logo colorido sobre fundo branco, linha verde `#0D843B` sob o topo, verde só no quadro de prazo; maquete aprovada em 2026-12-31):
  1. **Pedido confirmado**: quando o pedido nasce, ou seja, no pagamento aprovado ("pagou pagou", 3b). Número do pedido, data, itens (produto, variante, quantidade, preço unitário e total da linha), desconto (com o código do cupom), frete (serviço, valor ou "grátis"), total, forma de pagamento (PIX ou cartão, com as parcelas quando houver), endereço de entrega e o prazo total (produção + transportadora, o mesmo do quadro "Frete" da 3c).
  2. **Pedido enviado**: quando um envio é registrado no pedido (hoje no admin, na Fase 4 pelo FacilWork). Transportadora, código de rastreio e link de rastreio quando existirem.
  3. **Pedido cancelado**: quando o dono cancela o pedido no admin (o que já estorna no Mercado Pago, 3b). Aviso do cancelamento, com texto neutro sobre o dinheiro (abaixo).
- **Aviso de pedido novo** para o dono, em `contato@yespack.com.br`, a cada pedido criado: número, cliente, total, e o link do pedido no admin. Também chama a atenção quando o pedido tem marcas da 3b ("total divergente", "acima do estoque — produzir") ou frete honrado da 3c.
- Remetente `Yespack <pedidos@yespack.com.br>`. `pedidos@` é um apelido da caixa `contato@` no Google Workspace do responsável: as respostas dos clientes chegam lá, sem "Responder para".
- Cada e-mail sai **uma vez** por pedido e por motivo, mesmo com eventos repetidos.
- Envio pela AWS sem chave de acesso guardada: a máquina da homologação/produção envia com a permissão do seu papel (instance role).

## Não objetivos

- Página "acompanhe o seu pedido" aberta por link (o e-mail não tem botão "Ver o pedido"; decisão do responsável em 2026-12-31).
- E-mail de PIX aguardando, de pagamento recusado ou de carrinho abandonado: sem pedido não há e-mail; o Mercado Pago já avisa o pagador.
- Compra de etiqueta e rastreio automático (Fase 4). A 3d só reage ao envio registrado no pedido.
- E-mails de marketing, newsletter, contas de cliente.
- Checkout Transparente (3e, adiada para depois do lançamento).

## Anti-objetivos

- Mandar e-mail a um cliente por um pedido que não é dele, ou o mesmo e-mail duas vezes.
- Uma falha de e-mail que impeça ou desfaça um pedido, um cancelamento ou um envio. O e-mail é efeito colateral: falhou, fica registrado e o dono vê; o pedido segue.
- Credenciais da AWS no código, no Git, no `.env` ou no navegador.
- Endereços de e-mail ou dados pessoais do cliente nos logs (só o id do pedido e o tipo do e-mail).
- Enviar a clientes reais antes de o responsável aprovar (a conta começa no sandbox do SES, que já impede isso).

## Restrições

- Medusa 2.25.5: o envio passa pelo Notification Module, com um provider próprio (`AbstractNotificationProviderService`, canal `email`).
- Conta AWS `887970540108`, `us-east-1`, tag `project=facilecommerce`; o CDK em `infra/cdk` é o único meio de criar recursos. Nada do FacilWork.
- A conta nova começa no **sandbox do SES**: só envia para endereços verificados e com limite baixo. Para enviar a clientes, o responsável pede à AWS o acesso de produção (resposta costuma levar cerca de um dia). Na homologação, os testes usam endereços do responsável verificados no SES.
- DNS do `yespack.com.br` na Cloudflare. Hoje o domínio está fechado para e-mail: MX nulo (`0 .`), SPF `v=spf1 -all` e DMARC `p=reject`. A 3d abre o envio pelo SES e convive com o Google Workspace, mantendo o DMARC rígido.
- A loja de homologação (`homolog.yespack.com.br`) fica atrás do Cloudflare Access: nada do e-mail pode depender de um endereço dela. O logo vem de um endereço público (abaixo).
- Clientes de e-mail não mostram SVG (Gmail): o logo vai em PNG.
- Nenhum `.env*` é lido, impresso ou buscado por agentes. Segredos ficam no SSM, gravados pelo responsável.
- Desenvolvimento local e CI não chamam o SES.

## Abordagens consideradas

- **A — Provider de notificação próprio no Medusa, enviando pela API v2 do SES (escolhida pelo responsável).** Os e-mails saem de subscribers dos eventos do pedido, com modelos em React Email no código, testados como as outras integrações (3b, 3c). Credencial pelo papel da máquina. Custa escrever o provider e os modelos.
- **B — Plugin da comunidade para SES.** Menos código no começo, sem garantia para o Medusa 2.25 e preso ao jeito do plugin de montar os e-mails. Descartada pelo mesmo motivo dos plugins do Mercado Pago.
- **C — Modelos guardados no SES.** O texto ficaria na AWS, fora do Git e dos testes, e a linguagem de modelo do SES é limitada para listas de itens e valores. Descartada.

## O que foi decidido

### Pelo responsável (2026-12-31)

- Os quatro e-mails acima, e só eles.
- Remetente `pedidos@yespack.com.br`, apelido da caixa `contato@yespack.com.br` no Google Workspace. O responsável cria a conta do Workspace, a caixa e o apelido.
- Estilo "limpo" (A) da maquete.
- Sem botão "Ver o pedido".
- Abordagem A.

### Domínio e DNS

- Identidade do SES para o domínio `yespack.com.br` com Easy DKIM (três CNAMEs `*._domainkey`), criada no CDK.
- MAIL FROM próprio em `envio.yespack.com.br` (MX `feedback-smtp.us-east-1.amazonses.com` e TXT `v=spf1 include:amazonses.com -all`), para o SPF do SES não se misturar com o do Google no domínio raiz.
- No domínio raiz, para o Google Workspace: MX do Google, SPF `v=spf1 include:_spf.google.com -all` e o DKIM do Google (`google._domainkey`, TXT gerado pelo responsável no admin do Workspace).
- DMARC continua `p=reject`; os dois serviços passam porque cada um assina com DKIM alinhado ao `yespack.com.br`. Acrescenta-se `rua=mailto:contato@yespack.com.br` para receber os relatórios.
- Os registros entram pelo script da Cloudflare (`infra/cloudflare`), que hoje cuida de A e CNAME. Ele passa a conhecer MX e TXT e a gerenciar só os nomes de e-mail listados aqui (o raiz só para MX, SPF e DMARC; nunca o A/CNAME do raiz e do `www`, que continuam intocáveis). Os valores do SES vêm das saídas do CDK; o TXT do DKIM do Google é informado pelo responsável na execução. O script mostra o plano e só aplica com confirmação, como já faz.
- Ordem: o Workspace do responsável existe antes de o MX do Google entrar; os registros do SES podem entrar antes.

### Envio

- Provider `ses` no Notification Module (canal `email`), com `@aws-sdk/client-sesv2` (`SendEmail` com conteúdo simples: assunto, HTML e texto).
- Credencial: o papel da instância EC2 ganha `ses:SendEmail` restrito à identidade `yespack.com.br` e ao remetente `pedidos@yespack.com.br`. Sem chave de acesso.
- Um *configuration set* do SES com a lista de supressão da conta ligada (bounces e reclamações deixam de receber), exigência comum para o pedido de produção.
- Variáveis novas no backend (nomes ficam com o construtor), validadas no `validateEnv`: o remetente, o endereço do aviso ao dono, a região e o nome do *configuration set*, e a escolha do provider. Em produção todas são obrigatórias; em desenvolvimento e no CI, sem elas, o provider é o `local` do Medusa (escreve no log, sem enviar).
- O e-mail do cliente vem do pedido (`order.email`), nunca de dado vindo do navegador depois do pagamento.

### Gatilhos e idempotência

- **Pedido confirmado** e **aviso ao dono**: subscriber de `order.placed`.
- **Pedido enviado**: subscriber de `shipment.created` (o evento do `createShipmentWorkflow` do Medusa, com os `labels` de rastreio do fulfillment). Respeita o `no_notification` do evento: com a chave "enviar notificação" desligada no admin, o cliente não recebe o e-mail de envio (decisão minha, 2026-12-31). Na Fase 4, o FacilWork registra o envio com notificação.
- **Pedido cancelado**: subscriber de `order.canceled`.
- Antes de enviar, o subscriber confere se aquele e-mail já saiu para aquele pedido (e, no envio, para aquele fulfillment). Depois de enviado, grava no pedido (`order.metadata`, chave própria por tipo, com a data). Eventos repetidos não reenviam. Duas execuções simultâneas do mesmo evento não podem mandar dois: o construtor escolhe a trava (por exemplo, a trava de pedido que o Medusa já oferece, ou uma marca gravada antes do envio com estado "enviando").
- Falha no SES: o erro vai para o log (sem dados pessoais) e para o pedido como falha daquele e-mail (`order.metadata.email_errors`, com o motivo), mostrada no quadro "E-mails" do pedido no admin, com o selo "Falhou". O status de cada envio vem do próprio Notification Module do Medusa, que guarda cada e-mail com `idempotency_key` e status. (Ajuste do plano, 2026-12-31: em vez de uma marca no quadro de pagamento da 3b.) Falhas transitórias (limite de envio, rede) são tentadas de novo pelo próprio evento; falhas permanentes (endereço inválido, suprimido) não.

### Reenviar e-mail pelo admin (decisão do responsável, 2026-12-31)

- Na página do pedido, no admin, um quadro "E-mails" mostra cada e-mail do pedido (confirmação, envio por fulfillment, cancelamento): enviado (com a data), falhou (com o motivo legível) ou não enviado.
- Um botão "Reenviar" por e-mail do cliente manda de novo, de propósito, mesmo que já tenha saído. Antes de enviar, o dono pode corrigir o endereço do cliente; a correção grava o novo `order.email` (com o anterior guardado no histórico do pedido) e vale para os próximos e-mails.
- O reenvio passa pela mesma trava contra envio duplo simultâneo, grava a nova data e limpa a marca `email_falhou` daquele tipo quando dá certo.
- A rota do admin exige usuário autenticado do admin; o aviso ao dono não tem reenvio.

### Conteúdo

- Modelos em React Email no backend, renderizados no servidor para HTML e texto puro. Português do Brasil, valores em BRL como na loja.
- Assuntos: "Recebemos o seu pedido nº {n}", "O seu pedido nº {n} foi enviado", "O seu pedido nº {n} foi cancelado", e para o dono "Pedido novo nº {n} — {total}".
- Rodapé: "Dúvidas? É só responder este e-mail." e "Yespack · Botucatu/SP".
- Prazo no e-mail de confirmação: o `total_days` e as partes do `FreightRecord` do pedido (3c); com frete honrado, o valor cobrado.
- Pagamento (decisão minha, 2026-12-31): o e-mail mostra o **total do pedido** e a forma de pagamento (PIX ou cartão) quando o dado existir no pagamento do pedido; sem ele, "Pago pelo Mercado Pago". Parcelas e juros não são guardados hoje (`MpOrder` não traz o número de parcelas e o valor-base exclui juros, `order-state.ts`), e a 3d não passa a guardá-los. Abaixo do total, para cartão: "Parcelamentos com juros aparecem na fatura do cartão."

- Estorno no e-mail de cancelamento (decisão minha, 2026-12-31): um texto neutro que vale em qualquer estado do pagamento (estorno pelo cancelamento, reembolso já feito no painel do MP, contestação, pagamento em dobro): "Se houve cobrança, o valor será devolvido pelo Mercado Pago. No cartão, pode levar até duas faturas; no PIX, volta para a conta de origem." Sem prometer data.
- Pedidos com marcas da 3b ("total divergente", pagamento em dobro, reembolso no painel do MP, acima do estoque) ou frete honrado da 3c recebem os e-mails normais ("pagou pagou": o dono resolve por fora). O aviso ao dono destaca cada marca. Decisão minha, 2026-12-31, apoiada na regra do responsável da 3b.
- O logo vai em PNG, gerado a partir de `apps/store-yespack/public/brand/yespack-horizontal.svg` e servido por um endereço público do backend (`api.yespack.com.br`, fora do Access). O construtor escolhe a rota.

### Homologação e aceite

- Na homologação, o SES ainda em sandbox: os e-mails só chegam a endereços que o responsável verificar no SES.
- O pedido de acesso de produção ao SES é feito pelo responsável antes do lançamento, e entra no checklist da Fase 6.

## O que fica para o construtor

- Nomes das variáveis, do provider, dos arquivos e da rota do logo.
- A estrutura dos componentes React Email, desde que o resultado siga a maquete aprovada.
- A trava contra envio duplo simultâneo.
- Como testar o provider sem rede (cliente do SES simulado) e os subscribers com o Medusa de testes.

## Aceite

Na homologação, com o SES em sandbox e os endereços do responsável verificados:

1. Um pagamento aprovado (cartão `APRO`) gera um e-mail "Recebemos o seu pedido" no endereço do comprador, com itens, valores, frete, prazo e endereço iguais aos do pedido no admin, e um aviso "Pedido novo" em `contato@`.
2. O e-mail chega na caixa de entrada do Gmail (não no spam), com SPF, DKIM e DMARC aprovados nos cabeçalhos.
3. Responder ao e-mail cai na caixa do Workspace.
4. Registrar um envio com código de rastreio no admin gera "O seu pedido foi enviado" com a transportadora e o código.
5. Cancelar o pedido no admin gera "O seu pedido foi cancelado".
5b. Com um endereço errado no pedido, o envio falha e o pedido mostra a marca; o dono corrige o endereço no quadro "E-mails" e o "Reenviar" entrega a confirmação.
6. Reprocessar o mesmo evento não manda o e-mail de novo.
7. No celular (Gmail e o app de e-mail do iPhone), o e-mail fica legível sem rolagem lateral.
8. Testes automatizados cobrem o provider (SES simulado), os modelos (valores, frete grátis, desconto, parcelas), a idempotência e a falha de envio. Todas as suítes e o typecheck passam, inclusive sem `.medusa/types`.

## Do responsável

- Criar o Google Workspace do `yespack.com.br`, a caixa `contato@` e o apelido `pedidos@`, e gerar o DKIM do Google.
- Rodar o script da Cloudflare com o token (como na 5a).
- Verificar no SES os endereços de teste (a AWS manda um link de confirmação).
- Antes do lançamento, pedir à AWS o acesso de produção do SES.
