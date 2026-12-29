# Contrato: comprador e endereço do pedido

O que o checkout grava no pedido do Medusa e o FacilWork lê na Fase 4, para a nota fiscal e a etiqueta. Vale a partir da Fase 3a.

## Como ler

Pela **Admin API** do Medusa, com autenticação de admin. A Store API não devolve `order.metadata`.

```
GET /admin/orders/{id}?fields=id,display_id,email,total,+metadata,*shipping_address,*billing_address
```

| Onde | O quê |
|---|---|
| `metadata.buyer` | o comprador (abaixo) |
| `email` | e-mail do contato, que é também o da nota |
| `shipping_address` | endereço de entrega e telefone |
| `billing_address` | endereço da nota; por padrão, o mesmo conteúdo da entrega |

## `metadata.buyer`

O checkout grava o objeto em `cart.metadata.buyer`, e o Medusa copia o metadata do carrinho para o pedido. Pedidos que não vêm da conclusão do carrinho (rascunho criado no admin, pedidos anteriores à 3a) não têm `metadata.buyer`.

Concluído o pedido, o backend troca o `buyer` do carrinho por uma dica, `{ "type": "pf" | "pj", "document_end": "<3 últimos caracteres do documento>" }`, porque a Store API serve o carrinho concluído a quem tem o id dele. O comprador inteiro fica **só no pedido**: leia sempre `order.metadata.buyer`, nunca o carrinho.

| Campo | Tipo | Quando | Formato |
|---|---|---|---|
| `type` | `"pf"` ou `"pj"` | sempre | |
| `document` | texto | sempre | sem pontuação. PF: CPF, 11 dígitos. PJ: CNPJ, 14 caracteres `[0-9A-Z]{12}[0-9]{2}` |
| `name` | texto | sempre | PF: nome completo. PJ: nome de quem recebe |
| `company_name` | texto | só PJ, obrigatório | razão social |
| `icms` | `"contribuinte"`, `"isento"` ou `"nao_contribuinte"` | só PJ, obrigatório | situação no ICMS, as três da NF-e |
| `state_registration` | texto | só PJ com `icms` = `"contribuinte"`, obrigatório | Inscrição Estadual: 1 a 20 caracteres, dígitos e `.`, `-`, `/` |

**CNPJ alfanumérico.** A Receita emite CNPJ com letras nas 12 primeiras posições desde 2026-07-31. Guarde e compare como **texto**, nunca como número. As letras vêm em maiúsculas. O dígito verificador é o módulo 11 de sempre, com cada caractere valendo o código ASCII menos 48.

O backend recusa a conclusão do carrinho quando o comprador falta ou foge destas regras (inclusive o dígito verificador), e quando `shipping_address.phone` não tem 10 ou 11 dígitos. Ele não apara os textos nem recusa chaves a mais: ignore o que não está na tabela.

### Exemplos

Os documentos são valores de teste.

Pessoa física:

```json
{ "type": "pf", "document": "52998224725", "name": "Maria da Silva" }
```

Empresa contribuinte do ICMS:

```json
{
  "type": "pj",
  "document": "11222333000181",
  "name": "João Souza",
  "company_name": "Doces Souza Ltda",
  "icms": "contribuinte",
  "state_registration": "110.042.490.114"
}
```

Empresa isenta:

```json
{
  "type": "pj",
  "document": "12ABC34501DE35",
  "name": "Ana Lima",
  "company_name": "Ana Lima Confeitaria ME",
  "icms": "isento"
}
```

Empresa não contribuinte:

```json
{
  "type": "pj",
  "document": "11222333000181",
  "name": "Carlos Pereira",
  "company_name": "Associação Exemplo",
  "icms": "nao_contribuinte"
}
```

## Endereços

`shipping_address` e `billing_address` têm os mesmos campos.

| Campo | Conteúdo |
|---|---|
| `first_name`, `last_name` | `buyer.name` dividido no primeiro espaço (`last_name` pode vir vazio) |
| `company` | razão social, só em PJ |
| `phone` | DDD e número, 10 ou 11 dígitos, sem `+55` |
| `postal_code` | CEP, 8 dígitos |
| `address_1` | rua |
| `address_2` | complemento (pode vir vazio) |
| `city` | cidade |
| `province` | UF, duas letras. Compare sem diferenciar maiúsculas |
| `country_code` | `br` |
| `metadata.number` | número, texto livre (ex.: `100`, `s/n`) |
| `metadata.neighborhood` | bairro |
| `metadata.ibge_code` | código IBGE da cidade, 7 dígitos. **Pode faltar** |

**`ibge_code` ausente.** Ele só vem quando a cidade foi preenchida pela consulta de CEP. Falta quando o cliente digitou o endereço à mão (consulta fora do ar, CEP não encontrado), quando a consulta passou pelo serviço reserva (BrasilAPI) e ele não devolveu o código, ou quando o cliente trocou a cidade ou a UF depois da consulta. O FacilWork resolve o código a partir de cidade e UF (ou do CEP) na Fase 4, antes de emitir a nota.

## O que o backend não garante

O formato acima é o que o checkout da loja grava. Na conclusão, o backend confere só `buyer` e o telefone de entrega. Uma chamada direta à Store API pode criar pedido com o endereço incompleto, sem `metadata.number` ou `metadata.neighborhood`, ou com o telefone com máscara. Valide o endereço antes de emitir nota ou etiqueta, e tire do telefone o que não for dígito.
