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
| opções da variante | texto | cor e tipo de visor, quando variam entre as variantes; os valores vêm das listas abaixo e o backend confere (veja [Opções Cor e Visor](#opções-cor-e-visor)) |

### Módulo `productSpecs`

Modelos `product_spec` (padrão do produto, ligado a `product`) e `variant_spec` (ligado a `product_variant`), com os mesmos campos, todos opcionais:

| Campo | Tipo e limite |
|---|---|
| `material`, `color`, `window_type` | relação com `attribute_value`; na escrita: `material_id`, `color_id`, `window_type_id` |
| `grammage_gsm` | inteiro, 1 a 100000 (g/m²) |
| `assembled_length_cm`, `assembled_width_cm`, `assembled_height_cm` | número > 0, até 9999.99, 2 casas (caixa **montada**, C × L × A) |
| `min_quantity` | inteiro, 1 a 100000 |
| `step_quantity` | inteiro, 1 a 100000 (múltiplo de venda) |
| `production_days` | inteiro, 0 a 100000 (dias úteis; 0 = sai na hora, vazio conta como 0 no frete) |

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

## Opções Cor e Visor

Uma opção de produto segue uma lista de Atributos quando o título dela (sem acento e em minúsculas) é o que o perfil da loja diz em `attributeOptions` (Yespack: `{ "color": "Cor", "window_type": "Visor" }`). Sem `attributeOptions`, nada é conferido.

- **Valor aceito:** rótulo de um Atributo **ativo** da lista, sem diferença de maiúsculas e acentos; é gravado como o rótulo da lista. Fora disso, o pedido é recusado sem gravar: `A cor "{valor}" não está na lista de Atributos. Cadastre em Atributos ou escolha um valor da lista.` (`O visor "{valor}" …`).
- **Onde é conferido:** criação de produto e criação ou alteração de opção (hooks, `workflows/hooks/validate-attribute-options.ts`) e, por middleware, `POST /admin/product-options/:id/values/:value_id`, `POST /admin/products/:id/options/batch`, `POST /admin/products/:id` e `POST /admin/products/batch`. Nas duas últimas, só as opções que o pedido liga (`option_ids`): um produto com valor antigo fora da lista continua editável. Quem grava direto no módulo Product não é conferido. A importação CSV do admin ficou fora: a atualização de produtos existentes não passa por essa conferência (a criação passa pelo hook, sem teste próprio).
- **A opção manda na ficha técnica:** o subscriber `sync-option-attributes` (produto ou variante criados e alterados, valor de opção alterado) copia o Atributo da opção para `color`/`window_type` da variante. É assíncrono. Valor fora da lista não é copiado.
- `POST /admin/products/:id/specs` recusa uma cor ou visor diferente do da opção; no painel de dados técnicos o campo fica só leitura.
- **Trocar um valor fora da lista:** widget **Opções de Atributo** na página do produto (`GET`/`POST /admin/products/:id/attribute-options`, corpo `{value_id, label}`). O valor de opção é compartilhado: trocá-lo muda todos os produtos que o ligam. O `GET` devolve esses outros produtos em `other_products` de cada valor, e o widget mostra `Também muda em: {títulos}` (até 3 títulos e `+N`).

## Alterar as listas

| Alteração em `attribute_value` | Efeito |
|---|---|
| renomear | o slug segue o rótulo, os valores de opção com o rótulo antigo passam ao novo e os produtos atingidos são reindexados, num só workflow |
| passar para `review` ou apagar um valor em uso (opção ou ficha) | recusado com 409 e a lista dos produtos (`products`). O uso na ficha é contado no módulo: uma ficha cujo produto não se acha pelo link também recusa, com `products` vazio |

A integração com um valor `review` (desconhecido, veja [Listas](#listas-attribute_value)) pode gravá-lo na ficha técnica, mas **não** numa opção Cor/Visor: a opção só aceita valor ativo. Atributo `review` também não aparece na busca nem nos filtros.

## Evento `product-spec.updated`

Payload `{ "id": "<product_id>" }`, um por produto. Sai quando a ficha técnica é gravada (`upsertProductSpecsWorkflow`) e quando um Atributo muda (`updateAttributeValueWorkflow`). O índice de busca reindexa o produto ao recebê-lo: quem gravar fora desses workflows deixa a busca atrasada até o job de hora em hora (`jobs/reindex-products.ts`).

A loja lê os rótulos ativos em `GET /store/attribute-values` (com chave publicável).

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
- Cor ou visor desconhecido numa opção de variante: a opção recusa valor que não seja ativo na lista (veja acima).
