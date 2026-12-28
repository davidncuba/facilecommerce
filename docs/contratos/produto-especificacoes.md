# Contrato: dados de produto e atacado (para a Fase 4, FacilWork)

O que a integração FacilWork grava e lê no Medusa. Os nomes abaixo são estáveis. O transporte (endpoints, autenticação, payloads) é da Fase 4 e ainda não existe.

Fonte das decisões: [design da Fase 2 parte 1](../superpowers/specs/2026-12-28-fase-2a-produtos-admin-design.md). Este contrato tem precedência sobre o [spec da plataforma](../superpowers/specs/2026-12-28-plataforma-ecommerce-design.md) §5.6 e sobre o [roteiro](../superpowers/plans/2026-12-28-roadmap-ate-producao.md) no que divergirem.

## Dono dos dados (decidido)

- O FacilWork guarda nome, SKU, preço, estoque, dados técnicos e fotos.
- **Na criação** do produto, a integração preenche os dados técnicos e as fotos.
- **Depois disso**, tudo é livre para editar no admin do Medusa. A integração **nunca sobrescreve** dados de um produto que já existe (nome, dados técnicos, medidas, fotos etc.).
- Depois da criação, continua sincronizando **o estoque**: o FacilWork faz POST do saldo para o Medusa. Venda simultânea no mesmo segundo em canais diferentes é risco aceito.
- A unidade de estoque é 1 caixa. Cada modelo é uma variante, com SKU igual nos dois sistemas.
- Produto novo entra como **rascunho** e só é publicado por alguém no admin.
- O **preço base não é sincronizado** depois da criação (só o estoque); rever se for preciso.

## Regras de transporte (decididas)

- Webhooks assinados com HMAC nos dois sentidos, com credenciais FacilWork próprias por instância de loja.
- Deduplicação por `event_id`, retentativas com backoff, fila de falhas auditável e reconciliação periódica.
- Evento de estoque com versão/`occurred_at` mais antigo é ignorado.
- Estoque de SKU desconhecido fica pendente e é reprocessado depois da criação do produto.

## Onde cada dado fica

### Campos nativos do Medusa (por variante)

| Campo | Tipo | Uso |
|---|---|---|
| `sku` | texto | chave entre os dois sistemas |
| `weight` | número, g | expedição (Melhor Envio) |
| `length`, `width`, `height` | número, cm | medidas de **expedição** (não são as da caixa montada) |
| preço sem `min_quantity`, na moeda do perfil | decimal (`2.5` = R$ 2,50) | preço base |
| opções da variante | texto | cor e tipo de visor, quando variam entre as variantes; os valores vêm das listas abaixo (o backend não confere) |

### Módulo `productSpecs`

Modelos `product_spec` (padrão do produto, ligado a `product`) e `variant_spec` (ligado a `product_variant`), com os mesmos campos, todos opcionais:

| Campo | Tipo e limite |
|---|---|
| `material`, `color`, `window_type` | relação com `attribute_value`; na escrita: `material_id`, `color_id`, `window_type_id` |
| `grammage_gsm` | inteiro, 1 a 100000 (g/m²) |
| `assembled_length_cm`, `assembled_width_cm`, `assembled_height_cm` | número > 0, até 9999.99, 2 casas (caixa **montada**, C × L × A) |
| `min_quantity` | inteiro, 1 a 100000 |
| `step_quantity` | inteiro, 1 a 100000 (múltiplo de venda) |
| `production_days` | inteiro, 1 a 100000 (dias úteis) |

`color` e `window_type` no módulo valem quando não são opção da variante.

**Herança.** Campo `null` na variante usa o do produto. Sem nenhum dos dois: `min_quantity` = 1, `step_quantity` = 1 e os demais `null`.

**Regra do múltiplo.** O `min_quantity` resolvido precisa ser múltiplo do `step_quantity` resolvido, no produto e em todas as variantes. Caso contrário, a gravação inteira é recusada.

### Listas: `attribute_value`

| Campo | Valores |
|---|---|
| `kind` | `material`, `color`, `window_type` |
| `label` | texto exibido |
| `slug` | derivado do rótulo (`slugifyAttribute`: minúsculo, sem acento, espaços viram `-`); nunca enviado |
| `status` | `active` (padrão), `review` ("a revisar") |

O par (`kind`, `slug`) é único entre os não excluídos.

**Valor desconhecido vindo do FacilWork (decidido):**
1. Calcular o slug do texto recebido com `slugifyAttribute` (`src/modules/product-specs/validation.ts`).
2. Se já existe valor com o mesmo `kind` e `slug` (ativo ou a revisar), usar o `id` dele.
3. Senão, criar com `status: "review"`. Alguém revisa na página **Atributos** do admin.

A comparação é só pelo slug: "Papelão" e "papelao" são o mesmo valor; "Papel Kraft" e "Kraft" são dois.

## Como gravar e ler

Para gravar, use os workflows (não escreva no banco nem direto nos serviços):

| Operação | Rota do admin | Workflow |
|---|---|---|
| listar valores | `GET /admin/attribute-values?kind=&status=` | (não há filtro por `slug`; compare na lista) |
| criar valor | `POST /admin/attribute-values` `{kind, label, status}` | `createAttributeValueWorkflow` |
| ler dados técnicos (`spec` e `resolved`) | `GET /admin/products/:id/specs` | |
| gravar dados técnicos | `POST /admin/products/:id/specs` | `upsertProductSpecsWorkflow` |

```json
{
  "product": { "material_id": "attrval_...", "grammage_gsm": 300, "min_quantity": 10, "step_quantity": 5 },
  "variants": [{ "variant_id": "variant_...", "spec": { "grammage_gsm": 350 } }]
}
```

A alteração é parcial: campo ausente é mantido, `null` volta a herdar. Campo desconhecido é recusado.

Leitura pela loja (com chave publicável, só produto publicado no canal): `GET /store/products/:id/specs` devolve, por variante, `variant_id`, `spec` (já resolvida), `weight`, `length`, `width`, `height`.

## Preço base e atacado

- A integração grava só o **preço base** (sem `min_quantity`, fora de price list), e só na criação.
- Os preços com `min_quantity` > 1 na moeda da loja **pertencem ao recálculo de atacado**: não grave. O que for escrito à mão é substituído no próximo recálculo.
- Mudança de preço base pelos workflows de variante (`createProductVariantsWorkflow`, `updateProductVariantsWorkflow`, `upsertVariantPricesWorkflow`) dispara o recálculo pelos eventos `product-variant.created`/`updated`. Escrita direta no módulo de pricing **não** dispara.
- O recálculo é assíncrono (eventualmente consistente).
- Faixas e sobrescritas (módulo `wholesale`, modelos `wholesale_tier` e `wholesale_override`) são do admin; a integração não as grava.
- A loja lê as faixas em `GET /store/wholesale/variants?ids=a,b` (até 100).

## A decidir na Fase 4

- Endpoint, payloads e códigos de resposta.
- Detalhes da autenticação (cabeçalho, formato da assinatura, rotação do segredo).
- Variante nova (SKU novo) num produto que já existe: a integração cria ou não.
- Como o FacilWork agrupa SKUs em produto e variantes.
- Como as fotos são enviadas.
- Quais campos são obrigatórios na criação.
- Produto ou variante descontinuados no FacilWork.
