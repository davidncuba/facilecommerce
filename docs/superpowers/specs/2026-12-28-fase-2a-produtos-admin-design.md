# Fase 2 · parte 1 — Dados de produto, admin e regras de atacado

**Data:** 2026-12-28 · **Status:** aguardando aprovação final · **Roteiro:** Fase 2 (`docs/superpowers/plans/2026-12-28-roadmap-ate-producao.md`)
**Specs relacionados:** `2026-12-28-plataforma-ecommerce-design.md` (plataforma) e `2026-12-28-identidade-visual-design.md` (design system, já entregue).

## Intenção

A loja da Yespack precisa que cada caixa tenha os dados técnicos que o cliente usa para escolher (medidas, material, gramatura, cor, visor, peso) e as regras de venda que a fábrica impõe:
- quantidade mínima;
- múltiplo de venda;
- prazo de produção;
- preço de atacado por faixa de quantidade.

Esta parte cria esses dados no backend, as telas do admin para editá-los e a validação no servidor, para que a loja (parte 2) e a integração FacilWork (Fase 4) gravem e leiam campos conhecidos.

A Fase 2 foi dividida em três partes, cada uma com plano e revisão próprios:
1. dados de produto e admin (este documento);
2. páginas da loja;
3. busca, filtros e SEO.

## Decisões do responsável

- **Dono dos dados (muda o spec da plataforma):** na **criação** do produto, o FacilWork preenche os dados técnicos e as fotos. Depois disso, **tudo é livre para editar no admin do Medusa**, porque o FacilWork não tem todos os campos. A integração (Fase 4) não sobrescreve um produto que já existe; continua sincronizando só o estoque.
- **Armazenamento: abordagem 1, mista.**
  - **Campos nativos do Medusa, por variante:** `weight` (g), `length`, `width` e `height` (cm, medidas de **expedição**, usadas pelo Melhor Envio).
  - **Opções da variante:** cor e tipo de visor, quando variam entre as variantes do produto.
  - **Módulo próprio `product-specs`, ligado à variante:**
    - material;
    - gramatura (g/m²);
    - cor (quando não for opção);
    - tipo de visor (quando não for opção);
    - medidas da caixa **montada** (C × L × A, cm);
    - quantidade mínima;
    - múltiplo de venda;
    - prazo de produção (dias úteis).
  - **Herança:** o produto tem um registro padrão com os mesmos campos, e a variante herda tudo o que não sobrescrever. Assim os dados comuns não se repetem.
- **Mínimo e múltiplo por variante**, com padrão no produto. Isso combina com estoque e atacado, que também são por variante.
- **Atacado** (decidido antes, no spec da plataforma):
  - **Faixas padrão da loja**, em % de desconto sobre o preço base da variante. Os valores ainda não estão definidos e são editados no admin.
  - **Sobrescrita por variante.**
  - O workflow grava preços nativos do Medusa com `min_quantity`/`max_quantity`.
  - As quantidades de modelos diferentes não se somam.
  - Uma flag liga ou desliga o atacado por loja: `features.wholesale` do perfil da loja, que já existe.
- **Sobrescrita de atacado por variante:**
  - usa as **mesmas faixas** (quantidades) da loja, e o responsável informa o **R$ por caixa** de cada faixa;
  - uma faixa deixada em branco usa o % padrão;
  - se as faixas da loja mudarem, a página Atacado lista as sobrescritas que ficaram sem faixa correspondente, para revisão;
  - o botão "aplicar a todas as variantes do produto" evita repetir.
- **Atacado e promoções nunca se somam:** o cliente paga **o menor** entre o preço de atacado e o preço promocional (price list de promoção). Cupons seguem a mesma regra: o desconto do cupom não se aplica a uma linha que já está em preço de atacado, se isso deixar o preço abaixo do menor dos dois. A base do % de atacado é sempre o preço base da variante, sem promoção.
- **Material, cor e tipo de visor são listas fixas** mantidas no admin (ex.: materiais "Papel cartão", "Kraft", "Duplex"):
  - os filtros da loja e a integração FacilWork usam esses valores;
  - um valor desconhecido vindo do FacilWork (Fase 4) entra com a marca "a revisar" e não cria duplicata;
  - quando cor ou visor são opção da variante, os valores da opção vêm da mesma lista.
- **Personalizadas** (para a parte 2):
  - cada pedido de orçamento é gravado numa lista no admin;
  - um aviso por e-mail é enviado quando a Fase 3 entregar o envio (SES).

## Objetivos

1. Um módulo `product-specs` com validação de tipos e limites (números positivos, mínimo ≥ 1, múltiplo ≥ 1, mínimo múltiplo do passo).
2. Um painel (widget) na página do produto no admin para editar os dados do produto e de cada variante, mostrando o que é herdado e o que foi sobrescrito.
3. Uma página **Atacado** no admin (rota própria no menu lateral) com:
   - as faixas padrão da loja (lista de faixas com quantidade inicial, quantidade final ou aberta, e % de desconto);
   - a lista de variantes que têm sobrescrita, cada uma com o link para editá-la.
4. Um workflow **recalcular preços de atacado**, que grava os preços nativos com `min_quantity`/`max_quantity` a partir do preço base. Ele roda quando:
   - as faixas padrão mudam;
   - o preço base de uma variante muda;
   - uma sobrescrita é salva.
5. Validação no servidor ao adicionar e alterar item no carrinho. A quantidade abaixo do mínimo ou fora do múltiplo é **recusada com mensagem em pt-BR**, nunca ajustada em silêncio.
6. API da loja expondo os dados técnicos e as regras de venda de cada variante, para a parte 2.
7. Produtos de demonstração `[FICTÍCIO]` atualizados com todos os campos e com faixas de atacado de exemplo, também `[FICTÍCIO]`.

## Não objetivos

- Páginas da loja (parte 2), busca, filtros e SEO (parte 3).
- Integração FacilWork (Fase 4). Aqui só se garante que os campos existam com nomes estáveis.
- Preços negociados por cliente B2B ou aprovação de lojistas (fora do MVP).
- Faixas que somem modelos diferentes.

## Anti-objetivos

- Um preço vindo do navegador ser aceito. O preço é sempre calculado no servidor pelo Medusa.
- A quantidade do cliente ser alterada sem aviso.
- Duas fontes de preço de atacado concorrentes. Se alguém editar à mão, no editor de preços nativo, um preço com quantidade mínima, o próximo recálculo sobrescreve, e o admin avisa isso na página Atacado.
- Valores reais de atacado inventados. Os exemplos levam o rótulo `[FICTÍCIO]`.

## Abordagens consideradas (armazenamento)

1. **Mista: nativos, mais o módulo `product-specs` (escolhida).** O frete e os filtros funcionam direto, os dados ficam tipados no banco e a Fase 4 grava em campos conhecidos. Dá um pouco mais de trabalho.
2. **Tudo em `metadata`, validado pelo código.** É mais rápido, mas filtrar é difícil, o banco não protege os dados e as medidas ficam duplicadas para o frete.
3. **Só nativos, mais tags e categorias.** Não exige código, mas gramatura e prazo ficam sem tipo, e o mínimo e o múltiplo não têm onde morar.

## Restrições

- Medusa 2.25.5. Siga os padrões do Medusa v2: módulos, links, workflows, rotas de API, widgets e rotas do admin. Não reimplemente o core. As skills `building-with-medusa` estão instaladas no projeto.
- Os valores em BRL são decimais, como no Medusa v2.
- Tudo o que a Fase 1 exige continua valendo: perfil da loja validado, nenhum segredo no Git, testes de integração com módulos em memória e o CI verde.
- O admin fica em pt-BR, com textos curtos e claros.
- O admin usa `@medusajs/ui`, o padrão do admin do Medusa. O design system da Yespack é para a loja.

## Deixado para o builder

- O formato exato das tabelas do módulo e os nomes das colunas, desde que fiquem estáveis e documentados para a Fase 4.
- Como armazenar as faixas padrão da loja: no módulo ou em um módulo de configurações. Para cada loja, há uma instância do Medusa e um banco.
- A ordem e o arredondamento do recálculo de preços. Proposta: arredondar para 2 casas e testar na borda de cada faixa.
- *(decisão do Claude, conferir)* Quando o mínimo não é múltiplo do passo, o admin recusa salvar: por exemplo, mínimo 10 e múltiplo 4.
