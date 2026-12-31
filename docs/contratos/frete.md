# Contrato: frete do pedido

O que a loja grava sobre o frete e o FacilWork lê na Fase 4, para comprar a etiqueta no Melhor Envio e emitir a NF-e. Vale a partir da Fase 3c. A loja só cota e registra: não compra etiqueta, não emite nota e só chama o cálculo de frete do Melhor Envio.

## Como ler

Pela **Admin API** do Medusa, junto com o [comprador e o endereço](pedido-comprador.md):

```
GET /admin/orders/{id}?fields=id,display_id,*shipping_address,*shipping_methods
```

| Onde | O quê |
|---|---|
| `shipping_methods[].data.freight` | o registro do frete (abaixo) |
| `shipping_methods[].amount` | o valor cobrado, o mesmo de `charged_price` |
| `shipping_methods[].data.freight_key` | chave interna da cotação: ignore |

No admin, os mesmos dados aparecem no quadro **Frete** da página do pedido.

Pedido sem `data.freight` não passou pela cotação (pedido anterior à 3c, rascunho criado no admin ou outro provider de entrega). O registro é montado no servidor: nada do que o navegador envia entra nele, e o backend recusa concluir um carrinho cujo método do Melhor Envio não o tenha.

## `data.freight`

Valores em **reais** (não em centavos), pesos em kg, medidas em cm, prazos em dias úteis.

| Campo | Tipo | Conteúdo |
|---|---|---|
| `service_id` | número | id do serviço no Melhor Envio (perfil da loja: 1 PAC, 2 SEDEX, 3 .Package, 4 .Com) |
| `name` | texto | nome do serviço, como o Melhor Envio devolveu |
| `carrier` | texto | transportadora, como o Melhor Envio devolveu |
| `real_price` | número | preço cotado no Melhor Envio para o envio |
| `charged_price` | número | valor cobrado do cliente |
| `free_shipping` | booleano | `true` quando `charged_price` é 0; a loja paga a etiqueta |
| `carrier_days` | número | prazo da transportadora |
| `production_days` | número | prazo de produção: o maior entre os itens |
| `total_days` | número | `production_days` + `carrier_days`, o prazo mostrado ao cliente |
| `volumes` | lista | os volumes do envio (abaixo) |
| `quoted_at` | texto | data e hora da cotação (ISO 8601) |
| `honored` | `true` | só quando o valor pago foi mantido sem a cotação atual confirmá-lo; ausente ou `null` nos outros casos |
| `honored_reason` | texto | com `honored`: `rule_ended`, `price_changed` ou `melhorenvio_unavailable` |
| `current_quote` | objeto | com `honored`, quando houve cotação na conclusão: `{ real_price, carrier_days, total_days }` |

### `volumes[]`

| Campo | Conteúdo |
|---|---|
| `weight_kg` | peso, arredondado para cima ao quilo inteiro; no máximo 30 |
| `length_cm`, `width_cm` | as da maior folha do volume |
| `height_cm` | soma das espessuras das unidades, arredondada para cima (mínimo 1) |
| `insurance_value` | valor declarado: parte, proporcional ao peso, da soma de preço unitário × quantidade dos itens (antes de cupom) |

O CEP de destino é o do `shipping_address`. O de origem é o do local de estoque e não vai no registro.

## Valor pago honrado

A conclusão do pedido vem sempre depois do pagamento, então uma mudança de frete não recusa o pedido (decisão do responsável): ele sai com o valor do método de entrega, e o registro fica marcado.

| `honored_reason` | Quando |
|---|---|
| `rule_ended` | o frete foi cobrado como grátis e a regra de frete grátis não vale mais na conclusão |
| `price_changed` | a cotação atual dá outro valor para o serviço |
| `melhorenvio_unavailable` | não houve cotação atual do serviço na conclusão: Melhor Envio fora do ar, serviço que não voltou na resposta ou carrinho que não pôde ser cotado |

Para quem compra a etiqueta:

- `charged_price` é o que o cliente pagou; o custo da etiqueta pode ser outro. A diferença é da loja.
- `current_quote`, quando há, é o preço mais recente.
- Se origem, destino e volumes não mudaram, os outros campos são os da cotação original. Se mudaram, são os da cotação atual. Sem cotação atual, `volumes` descreve o carrinho na conclusão, mas `real_price` e os prazos podem ser os da cotação anterior. Se o carrinho não pôde nem ser cotado (item sem dados de envio, por exemplo), `volumes` também são os anteriores. Nos dois casos, cote de novo antes de comprar.

## Exemplo

Os valores são de exemplo.

```json
{
  "service_id": 1,
  "name": "PAC",
  "carrier": "Correios",
  "real_price": 58.4,
  "charged_price": 0,
  "free_shipping": true,
  "carrier_days": 6,
  "production_days": 5,
  "total_days": 11,
  "volumes": [
    { "weight_kg": 18, "length_cm": 42, "width_cm": 36, "height_cm": 17, "insurance_value": 450 },
    { "weight_kg": 18, "length_cm": 42, "width_cm": 36, "height_cm": 17, "insurance_value": 450 }
  ],
  "quoted_at": "2027-01-05T13:20:00.000Z",
  "honored": true,
  "honored_reason": "rule_ended",
  "current_quote": { "real_price": 58.4, "carrier_days": 6, "total_days": 11 }
}
```
