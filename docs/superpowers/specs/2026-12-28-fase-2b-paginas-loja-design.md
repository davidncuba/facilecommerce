# Fase 2b — Páginas da loja Yespack (design)

**Data:** 2026-12-28 · **Status:** aprovado pelo responsável (2026-12-29)
**Depende de:** Fase 2a (dados técnicos, faixas de atacado, validação do carrinho) e identidade visual (`packages/ui`).
**Fontes:** `YESPACK_PROJETO.md` §4, §5 e §10 (Fase 2); `docs/superpowers/plans/2026-12-28-roadmap-ate-producao.md` (Fase 2 e "Herdado da parte 1"); `docs/contratos/produto-especificacoes.md`.

## Intenção e o porquê

Uma loja que o cliente da Yespack usa no celular para achar a caixa, escolher a quantidade, ver o preço certo da faixa de atacado e pôr no carrinho sem quebrar as regras de mínimo e múltiplo. Esse é o aceite da Fase 2 no `YESPACK_PROJETO.md`.

**Quem compra (do responsável):**
1. **Confeitaria e doceria (o mais forte):** caixas para docinhos e ovo de colher. Compra em quantidade (50 a 500), volta todo mês e já sabe a medida. Quer achar rápido e ver quanto economiza ao subir a quantidade.
2. **Lojas que compram caixas de presente:** também em volume. Escolhem mais pelo visual (cor, visor, tamanho) do que pela medida exata.

A Fase 2 tem três partes: (1) dados de produto e admin, já feita; (2) páginas da loja, este documento; (3) busca, filtros e SEO.

## Objetivos

1. Páginas em pt-BR, mobile-first, com os componentes de `packages/ui`.
2. Na página do produto e no carrinho, o cliente vê o preço da faixa, a tabela de faixas e quanto falta para o próximo desconto. O preço que vale é o do servidor.
3. O carrinho respeita o mínimo e o múltiplo, e mostra as mensagens do servidor quando recusa.
4. Os pedidos de Personalizadas ficam numa lista no admin, com status.
5. O destaque da home pode ser trocado no admin sem mexer em código (para a Páscoa, por exemplo).
6. Tirar as telas, rotas e textos em inglês do starter que esta parte substitui.

## Não objetivos (desta parte)

- **Parte 3:** busca, filtros, ordenação, SEO (metadata por página, canonical, sitemap, robots, JSON-LD), imagens otimizadas além do básico do `next/image`, e a validação de cor e visor contra as listas de Atributos (decisão do responsável, 2026-12-28).
- **Fase 3:**
  - checkout, frete, pagamento e página do pedido;
  - conta do cliente (login, cadastro, pedidos, endereços);
  - aviso por e-mail das Personalizadas.
- Botão ou número de WhatsApp: o responsável ainda não tem o número.
- Envio de arquivo (arte, logotipo) no formulário de Personalizadas.
- Textos reais de Sobre e Políticas: o responsável fornece antes do lançamento.

## Anti-objetivos

- O cliente conseguir pôr no carrinho uma quantidade que o servidor recusaria, sem ver por quê.
- Preço ou desconto calculado só no navegador e tratado como verdade. O navegador só mostra uma estimativa; o carrinho do Medusa é a fonte.
- Ofertas, preços, avaliações ou depoimentos fictícios apresentados como reais. Tudo o que é fictício leva `[FICTÍCIO]`.
- Quebrar o carrinho ao tirar o país da URL.

## Restrições

- Next.js 16 (App Router) em `apps/store-yespack`, hospedado na Vercel (Fase 5). O backend Medusa fica na AWS.
- Componentes e tema de `packages/ui`: Button, Badge, QuantitySelector, Price, WholesaleTierTable, WholesaleProgress, ProductCard, Alert, Skeleton e sonner. Pendências herdadas da identidade visual que se resolvem aqui (roadmap, "Herdado da identidade visual"):
  - `ProductCard` com Next `Link` e `Image` e placeholder em `onError`;
  - `WholesaleProgress` some quando todas as faixas têm o mesmo preço;
  - estado pendente no `QuantitySelector` com carrinho assíncrono;
  - Sonner: fazer o merge de `style` e `className`;
  - deslocamento do painel do carrinho;
  - remover o starter e o `@medusajs/ui-preset` conforme as telas são refeitas.
- Os dados vêm das rotas da Fase 2a:
  - `GET /store/products/:id/specs` (especificações resolvidas);
  - `GET /store/wholesale/variants?ids=` (faixas; até 100 ids);
  - a linha do carrinho em atacado tem `metadata.wholesale_tier_min_quantity`;
  - com a flag de atacado desligada, as faixas vêm vazias e a loja não mostra nada de atacado.
- Mensagens de quantidade são as do servidor: `A quantidade mínima deste produto é {min} caixas.` e `Este produto é vendido em múltiplos de {step} caixas.`
- Só Brasil, só pt-BR, BRL. Não usar credenciais da AWS do FacilWork. Não gravar segredos no Git. Redis do projeto na porta 6380.

## Abordagens consideradas

1. **Refazer dentro da loja atual, aproveitando a ligação com o Medusa (escolhida pelo responsável).**
   - As rotas novas ficam em `apps/store-yespack`.
   - Reaproveita de `src/lib/data` o carrinho, os produtos, a região, os cookies e as ações do servidor.
   - As telas do starter são apagadas conforme as novas entram.
   - **Custo:** tirar o país da URL com cuidado, fixando a região do Brasil.
2. **Loja nova do zero.** O código fica mais limpo, mas refaz carrinho e sessão sem ganho para o cliente agora e deixa a Fase 3 sem base.
3. **Só trocar o visual do starter.** É o mais rápido, mas mantém as rotas em inglês e o `/br/`, contra o projeto, e leva a dívida do starter para a parte 3.

## O que foi decidido

### Rotas (pt-BR, sem país na URL)

| Rota | Conteúdo |
|---|---|
| `/` | Home |
| `/produtos` | Todos os produtos, em grade. Busca, filtros e ordenação vêm na parte 3 |
| `/categoria/[slug]` | Produtos de uma categoria do Medusa |
| `/produto/[slug]` | Página do produto. O slug é o `handle` do Medusa |
| `/carrinho` | Carrinho |
| `/atacado` | Benefícios e condições do atacado |
| `/personalizadas` | Formulário de orçamento |
| `/sobre` | Fabricação própria, história e contato |
| `/politicas/[slug]` | `privacidade`, `entregas`, `trocas` e `condicoes` |

- A região é fixa no Brasil. O país sai da URL, e o seletor de país e de idioma sai da loja.
- Os endereços antigos do starter (`/br/products/...`, `/br/store`, `/br/categories/...` etc.) redirecionam com 308 para os novos.
- As rotas do checkout e da conta continuam funcionando onde a Fase 3 precisa delas, mas não aparecem na navegação (ver "Conta e checkout").

### Home

- **Topo: destaque trocável pelo admin.** Uma coleção do Medusa com handle fixo (proposta: `destaque`). O título da coleção é o título do bloco ("Páscoa 2027", por exemplo), e os produtos da coleção aparecem em cards. Sem a coleção, ou com ela vazia, o bloco some.
- **Categorias fortes logo depois:** "Docinhos" e "Ovo de colher" com mais destaque, e "Caixas para presente" em seguida. Depois vêm as outras categorias.
- **Bloco curto de atacado:** "a partir de N caixas você paga menos", com um exemplo de economia calculado das faixas reais da loja e um link para `/atacado`. Some se a flag estiver desligada.
- **Diferenciais da fabricação própria:** textos marcados `[FICTÍCIO]` até chegarem os reais.
- Não entram vitrine de novidades, avaliações nem depoimentos.

### Card de produto (listas)

- Mostra foto, nome e a medida em destaque (por exemplo, "15×12×4 cm"). A medida vem de "medidas da caixa montada" nas especificações. Quando falta, cai para as medidas de expedição.
- Mostra o preço por caixa a partir do preço base e o selo "atacado a partir de {N}" (a primeira faixa). Sem faixas, não há selo.

### Página do produto

Ordem no celular:
1. Fotos.
2. Nome, medida e preço por caixa.
3. Seletor de quantidade. Começa no mínimo do produto, sobe e desce no múltiplo e não aceita menos que o mínimo. Ao digitar um número fora do múltiplo, avisa com a mesma regra do servidor.
4. Botão "Adicionar ao carrinho" e o total da linha estimado.
5. Barra "faltam N para o próximo desconto" e tabela de faixas, com a faixa atual marcada.
6. Especificações: medidas montada e de expedição, material, gramatura, cor, visor, prazo de produção, mínimo e múltiplo. Usa o valor resolvido (herdado do produto quando a variante não define).

- **Variantes:** quando o produto tem mais de uma variante (cor, visor), o cliente escolhe antes de adicionar. Mínimo, múltiplo, especificações e faixas são os da variante escolhida.
- **Recusa do servidor:** a mensagem dele aparece no toast e perto do seletor. A quantidade não é ajustada sem avisar.
- Atributos com status "a revisar" aparecem normalmente na loja (regra da 2a).

### Estoque

- **Decisão do responsável:** o estoque é o limite de venda. Quando ele precisa vender acima do físico, lança estoque virtual no FacilWork, que manda o número para a loja.
- O Medusa continua com `manage_inventory: true` e sem venda acima do estoque.
- **Página do produto:**
  - mostra "Esgotado" e desliga o botão quando a variante escolhida não tem estoque;
  - o seletor de quantidade não passa do disponível, arredondado para baixo no múltiplo;
  - se o disponível ficar abaixo do mínimo, a variante conta como esgotada.
- **Carrinho:**
  - a recusa do Medusa por falta de estoque aparece em pt-BR, com quantas caixas há disponíveis;
  - a quantidade não é ajustada sem avisar.
- **Listas:** o card mostra o selo "Esgotado" quando nenhuma variante do produto pode ser vendida.

### Carrinho

- Cada linha mostra:
  - foto, nome, variante e medida;
  - o seletor de quantidade com as mesmas regras;
  - o preço unitário que o servidor cobrou;
  - o selo "atacado" quando a linha tem `metadata.wholesale_tier_min_quantity`;
  - a barra "faltam N";
  - o total da linha.
- **Cupom:** campo de cupom. Se um código enviado não aparece em `cart.promotions` depois de aplicado, mostra "cupom não se aplica a itens em atacado". O cupom não volta sozinho se a quantidade cair abaixo da faixa.
- Remover a linha é sempre permitido.
- **Totais:** subtotal, descontos e "frete calculado na próxima etapa".
- O botão "Finalizar compra" leva ao checkout atual do starter, que a Fase 3 refaz.

### Atacado (`/atacado`)

- Explica as faixas com os números reais cadastrados no admin. Hoje os de demonstração são 50–199: 10% e 200+: 18%, marcados como fictícios no admin e não na loja.
  - *Decisão do Claude, conferir:* mostrar os percentuais das faixas padrão, com o aviso "pode variar por produto", porque um produto pode ter faixas próprias.
  - O exemplo de economia sai de um produto real; proposta: o primeiro da coleção `destaque`, ou o primeiro do catálogo.
  - Para isso entra uma rota de leitura `GET /store/wholesale/tiers` com as faixas padrão. Ela segue a flag de atacado: com a flag desligada, a lista vem vazia.
  - O bloco de atacado da home usa a mesma rota.
- Traz um exemplo de economia e as condições: mínimo e múltiplo por produto, preço por caixa, atacado e promoção não somam, e vale o menor preço.
- Botão "Pedir orçamento" que leva a `/personalizadas`.
- Se a flag estiver desligada, a página diz que no momento não há condições de atacado e mostra só o botão de orçamento.

### Personalizadas (`/personalizadas`)

**Formulário:**

| Campo | Obrigatório | Observação |
|---|---|---|
| Nome | sim | |
| Telefone / WhatsApp | sim | o número do cliente |
| E-mail | sim | |
| Empresa / confeitaria | não | |
| Para que é a caixa? | não | Docinhos, Ovo de colher, Presente, Outro |
| Medida aproximada | não | ex.: 15×12×4 cm |
| Quantidade | sim | |
| Com sua marca? | não | Sim / Não |
| Prazo desejado | não | data |
| Mensagem | não | |

- **Backend:** módulo próprio, no padrão dos módulos da 2a.
  - Rota da loja `POST /store/custom-quotes`, validada por zod, com limite de envios por IP e um campo escondido contra robôs. Não usa captcha.
  - A resposta é só sucesso ou erro: não devolve dados de outros pedidos.
- **Admin:** página "Personalizadas" com a lista (data, nome, contato, quantidade e status) e o detalhe do pedido. Status: Novo, Em contato, Fechado e Perdido.
- **Depois de enviar:** mensagem de confirmação. Sem e-mail até a Fase 3.

### Sobre e Políticas

- Textos em arquivos simples no código, marcados `[FICTÍCIO]`.
- As políticas são privacidade, entregas, trocas e condições.
- Os textos reais, principalmente os jurídicos, vêm do responsável antes do lançamento (Fase 6).

### Conta e checkout

- Os links de conta e login saem do cabeçalho e do rodapé (decisão do responsável). A Fase 3 refaz a conta junto com o checkout.
- O checkout atual continua acessível só pelo botão do carrinho, sem refazer o visual agora.
- Na rota nova, sem país na URL, ele precisa funcionar ou levar a um aviso claro de "em construção".

### Navegação e rodapé

- **Cabeçalho:** logo, categorias, Atacado, Personalizadas e carrinho com contagem.
- **Rodapé:** categorias, Atacado, Personalizadas, Sobre e Políticas.
- Sem WhatsApp, sem conta e sem seletor de país ou idioma.

### Dados de demonstração

- O seed demo ganha as categorias e a coleção `destaque`, todas marcadas `[FICTÍCIO]`.
- **Categorias:** as de `YESPACK_PROJETO.md` §4 que se aplicam: Docinhos, Ovo de colher, Caixas para presente, Brownies e bombons, Flores e cachepôs e Com visor.
- Os 3 produtos de demonstração entram nas categorias e no destaque.
- O seed continua idempotente e recusando `NODE_ENV=production`.

## Deixado para quem constrói

- **Layout fino:** espaçamentos, grade e quantas colunas por tela, dentro do manual da marca (`docs/brand/yespack/manual.html`).
- **Região fixa e carrinho sem país:**
  - de onde vem a região (variável de ambiente com o id da região ou busca pelo país `br`);
  - como os cookies do carrinho continuam valendo;
  - como os redirects de 308 são feitos (`next.config` ou middleware).
- **Busca de faixas:** como buscar as faixas de várias variantes de uma vez para a grade (até 100 ids por chamada), e o cache.
- **Formulário de Personalizadas:**
  - o limite exato de envios por IP;
  - onde guardar o contador (o Redis do projeto);
  - os tamanhos máximos dos campos.
- **Nomes internos:** o nome do módulo e da tabela das Personalizadas (proposta: `custom_quote`).
- **Apagar ou manter** as peças do starter que não aparecem em nenhuma página nova (`ucp`, `buy`, `llms.txt`, `adyen`, `onboarding`). *Decisão do Claude, conferir:* apagar o que não for usado pelo checkout atual.
