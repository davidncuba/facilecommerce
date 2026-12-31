# Contrato: e-mails do pedido

Os e-mails que a loja manda sobre um pedido, o que grava no pedido e o que o FacilWork precisa fazer na Fase 4. Vale a partir da Fase 3d. Decisões: [spec da 3d](../superpowers/specs/2026-12-31-fase-3d-emails-ses-design.md). Como ligar na homologação: [`homologacao.md`](../operacao/homologacao.md#e-mails-amazon-ses-e-google-workspace). Caminhos relativos a `apps/backend/src`.

## Os quatro e-mails

Saem de `pedidos@yespack.com.br` (nome `Yespack`), sem "Responder para": `pedidos@` é um apelido da caixa `contato@`, onde as respostas chegam.

| Tipo (`kind`) | Para | Assunto | Gatilho |
|---|---|---|---|
| `order_confirmed` | `order.email` | `Recebemos o seu pedido nº {display_id}` | evento `order.placed` |
| `owner_new_order` | `EMAIL_OWNER_TO` (`contato@`) | `Pedido novo nº {display_id} — {total}` | evento `order.placed` |
| `order_shipped` | `order.email` | `O seu pedido nº {display_id} foi enviado` | evento `shipment.created` sem `no_notification`; um por fulfillment |
| `order_canceled` | `order.email` | `O seu pedido nº {display_id} foi cancelado` | evento `order.canceled` |

Conteúdo (modelos em `lib/email/templates/`, valores em BRL com `pt-BR`):

- **Confirmação:** itens, subtotal, desconto com o código do cupom, frete (o valor cobrado; `grátis` quando for o caso), total, prazo (`total_days`, produção e transportadora, do [registro do frete](frete.md); pedido sem registro sai sem o quadro), "Pago pelo Mercado Pago." seguido de "Parcelamentos com juros aparecem na fatura do cartão.", e o endereço de entrega. O pedido não guarda o método nem as parcelas.
- **Envio:** transportadora, códigos e links de rastreio dos `labels` do fulfillment, sem repetição. Só links `http(s)` entram. Sem código: "O código de rastreio chega em breve."
- **Cancelamento:** "Se houve cobrança, o valor será devolvido pelo Mercado Pago. No cartão, pode levar até duas faturas; no PIX, volta para a conta de origem.", e o resumo do pedido.
- **Aviso ao dono:** total, e-mail do cliente, as marcas do pedido (pagamento, da 3b, e "Frete honrado", da 3c), o resumo e o link do pedido no admin (`ADMIN_PUBLIC_URL`).

Rodapé de todos: "Dúvidas? É só responder este e-mail." e "Yespack · Botucatu/SP". O logo é um PNG servido por `GET /email/logo` (público, cache de 24 h), a partir de `BACKEND_PUBLIC_URL`.

## Envio e idempotência

Cada e-mail é uma notificação do Notification Module (canal `email`, `template` = tipo, `resource_id` = id do pedido), com a `idempotency_key`:

| E-mail | Chave |
|---|---|
| Confirmação | `order_confirmed:{order_id}` |
| Aviso ao dono | `owner_new_order:{order_id}` |
| Cancelamento | `order_canceled:{order_id}` |
| Envio | `order_shipped:{order_id}:{fulfillment_id}` |
| Reenvio pelo admin | a chave do e-mail + `:resend:{timestamp em ms}` |

- O envio corre sob a trava `email:{chave}`: o mesmo evento entregue duas vezes manda um e-mail só.
- O e-mail que já saiu é pulado: basta uma notificação `success` do mesmo pedido e tipo (no envio, do mesmo fulfillment), inclusive a de um reenvio pelo admin. Chave com notificação `pending` (um envio que caiu no meio) também, com aviso no log; o reenvio resolve.
- Uma falha de e-mail nunca desfaz nem bloqueia pedido, envio ou cancelamento.
- A falha transitória do SES (limite de envio, tempo esgotado, erro 5xx) é tentada de novo dentro do próprio envio pelo SDK da AWS, até 3 tentativas. Se ainda falhar, fica em `email_errors`, aparece como "Falhou" no admin e o dono usa **Reenviar**. Não há outra nova tentativa automática.
- Os logs levam só o id do pedido, o id do fulfillment, o tipo do e-mail, a razão fixa e o nome do erro, sem endereço nem nome.

Sem a configuração de e-mail (desenvolvimento), o provider `local` do Medusa atende o canal: nada é enviado, mas a notificação fica como sucesso e o quadro do admin mostra "Enviado".

## O que fica no pedido (`order.metadata`)

Quem escreve no `metadata` usa a trava `order-metadata:{order_id}` (`lib/order-metadata.ts`), a mesma das marcas de pagamento da 3b, porque o Order Module troca o objeto inteiro.

**`email_errors`**: a última falha de cada e-mail, pela chave (sem o sufixo de reenvio). Apagada quando o e-mail sai.

```json
{
  "order_confirmed:order_01...": {
    "reason": "O SES recusou o e-mail: endereço inválido ou bloqueado. (MessageRejected)",
    "at": "2026-12-31T12:00:00.000Z"
  }
}
```

A razão é uma mensagem fixa em português, às vezes com o nome do erro do SES entre parênteses; nunca traz a mensagem do SDK. Falhas antes do envio (pedido sem e-mail, fulfillment de outro pedido) também são gravadas, mesmo sem notificação.

**`email_changes`**: histórico das correções de endereço feitas no reenvio. O `order.email` passa a valer o novo endereço, para este e os próximos e-mails.

```json
[{ "from": "errado@exemplo.com", "to": "certo@exemplo.com", "at": "2026-12-31T12:00:00.000Z" }]
```

## Rotas do admin

Exigem usuário autenticado do admin.

### `GET /admin/orders/:id/emails`

```json
{
  "email": "cliente@exemplo.com",
  "emails": [
    {
      "kind": "order_confirmed",
      "fulfillment_id": null,
      "status": "sent",
      "sent_at": "2026-12-31T12:00:00.000Z",
      "reason": null,
      "to": "cliente@exemplo.com"
    }
  ]
}
```

Linhas: a confirmação; um envio por fulfillment enviado, do mais antigo ao mais novo; o cancelamento, só em pedido cancelado; e o aviso ao dono. `status` é o da notificação mais recente: `sent`, `failed`, `pending` ou `not_sent`. `reason` vem de `email_errors` e pode aparecer com `not_sent` (falha antes do envio). Pedido inexistente: 404.

### `POST /admin/orders/:id/emails/resend`

```json
{ "kind": "order_shipped", "fulfillment_id": "ful_01...", "email": "certo@exemplo.com" }
```

- `kind`: `order_confirmed`, `order_shipped` ou `order_canceled`. O aviso ao dono não tem reenvio. Campo desconhecido é recusado.
- `fulfillment_id`: obrigatório no `order_shipped`, e precisa ser um envio registrado deste pedido.
- `email` (opcional): aparado, em minúsculas e validado. Só muda o pedido se for diferente do atual, sem contar a caixa.
- Envia mesmo que o e-mail já tenha saído.

Resposta 200: `{ "status": "sent" }` ou `{ "status": "failed", "reason": "..." }`. O endereço corrigido continua gravado mesmo quando o envio falha. Recusas respondem 400 sem enviar nem mudar o pedido: e-mail inválido ("Informe um e-mail válido."), envio de outro pedido ou não registrado, e cancelamento de pedido não cancelado.

No admin, o quadro **E-mails** da página do pedido mostra cada linha como "Enviado em dd/mm/aaaa hh:mm", "Falhou", "Enviando" ou "Não enviado", a razão da falha e o botão **Reenviar** nos e-mails do cliente.

## Fase 4: o que o FacilWork precisa fazer

Registrar o envio no pedido **com notificação**, senão o cliente não recebe o e-mail:

```
POST /admin/orders/{order_id}/fulfillments/{fulfillment_id}/shipments
{
  "items": [{ "id": "ordli_...", "quantity": 10 }],
  "labels": [{ "tracking_number": "...", "tracking_url": "https://...", "label_url": "..." }],
  "no_notification": false
}
```

- O fulfillment precisa existir antes (`POST /admin/orders/{order_id}/fulfillments`).
- Os `labels` precisam ir no registro do envio: o e-mail sai na hora, com o que houver.
- A transportadora do e-mail é a do frete cotado; sem ela, o nome da opção de entrega.
- O FacilWork não manda o e-mail por conta própria.
