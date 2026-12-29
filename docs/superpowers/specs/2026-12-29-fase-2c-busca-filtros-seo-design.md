# Fase 2c — Busca, filtros, SEO e conferência de Cor/Visor (design)

**Data:** 2026-12-29 · **Status:** aprovado pelo responsável (2026-12-29)
**Depende de:** Fase 2a (módulo `product-specs`, listas de Atributos) e Fase 2b (páginas da loja em `(loja)`).
**Fontes:** `YESPACK_PROJETO.md` §4 e §5; `docs/superpowers/plans/2026-12-28-roadmap-ate-producao.md` (Fase 2, "Herdado da parte 1" e "Herdado da parte 2"); spec da 2a (listas fixas de material, cor e visor).

## Intenção e o porquê

É a parte 3 da Fase 2. O cliente precisa achar a caixa certa rápido, no celular. O cliente mais forte é a confeitaria ou doceria que compra de 50 a 500 caixas por mês e já sabe a medida. Em segundo lugar vêm as lojas de presente, que escolhem pelo visual: cor, visor e tamanho. A busca e os filtros servem aos dois. O SEO faz o Google mostrar os produtos com preço e disponibilidade.

Esta parte também fecha uma decisão da 2a (2026-12-28). Quando cor ou visor forem opção da variante, os valores têm de vir das listas da página Atributos, e o backend recusa o que não estiver nelas.

## Objetivos

1. **Busca** por texto no cabeçalho e em `/produtos`, em português, que aceita erro de digitação e acento faltando ("caixa ovo colher", "brigadero").
2. **Filtros** em `/produtos` e em `/categoria/[slug]`: categoria (só em `/produtos`), medida, material, cor e visor. Cada valor mostra quantos produtos têm ("Kraft (7)").
3. **Ordenação:** relevância (só com texto buscado), menor preço, maior preço e novidades.
4. **SEO:** title e description por página, canonical, sitemap e robots revisados, JSON-LD (Product/Offer, BreadcrumbList, Organization/WebSite com busca) e imagens otimizadas com `next/image`.
5. **Conferência de Cor/Visor:** quando a opção da variante é Cor ou Visor, o valor da opção tem de ser um rótulo da lista do Atributo. O backend recusa o resto, e o admin oferece a lista para escolher.

## Não objetivos (desta parte)

- Filtro "cabe N docinhos" ou por conteúdo. Pede um campo novo por produto, que ainda não existe.
- Filtro por faixa de preço e por gramatura.
- Autocompletar, sugestões e "você quis dizer".
- Busca de categorias, páginas ou posts (só produtos).
- Os itens herdados da parte 2 fora de SEO (cupom que some, selo do carrinho, estimativa com o carrinho, honeypot, testes faltantes). Continuam no roadmap.

## Anti-objetivos

- Um filtro que mostra um valor e devolve zero produtos, ou uma contagem diferente do resultado.
- Um produto em rascunho, ou de outro canal de vendas, aparecendo na busca.
- Um JSON-LD com avaliações, notas ou preços inventados. O preço e a disponibilidade têm de bater com a página.
- Um serviço novo para hospedar (Meilisearch, Algolia). A busca roda no Postgres que já existe.
- A busca deixar de funcionar quando o responsável edita a ficha técnica e o índice não é atualizado.

## Restrições

- Todas as da 2b continuam valendo: pt-BR, região fixa no Brasil, sem país na URL, catálogo com revalidação de 300 s, estoque lido sem cache, nada de WhatsApp, páginas de conta escondidas.
- O motor é o módulo de busca do Medusa 2.25 com o provider `search-postgres` (padrão quando hospedado fora da Medusa Cloud), exposto em `POST /store/search` por `configureStoreSearch` em `apps/backend/src/api/middlewares.ts`. O índice `product` fica em `apps/backend/src/search/product.ts`.
- O provider usa inglês por padrão (`language: "english"`, configuração `medusa_search_english` com `unaccent`). Com isso "caixas" não encontra "caixa". A língua tem de vir do perfil da loja: pt → português; a loja do Reino Unido, depois, usará inglês. A configuração `medusa_search_portuguese` (`unaccent` + `portuguese_stem`) não é criada pela migração do provider e tem de ser criada por nós.
- Multi-loja: nada específico da Yespack em código da plataforma. Os nomes das opções Cor e Visor e a língua vêm do perfil ou das listas de Atributos.
- O backend precisa passar no typecheck também sem `apps/backend/.medusa/types` (o CI não tem esse diretório).

## Abordagens consideradas

- **A. Usar o índice de busca que já existe (escolhida pelo responsável).** Os dados técnicos resolvidos (variante → produto) entram no documento do índice, que dá texto com tolerância a erro, filtros e contagens numa só consulta. Também serve a loja do Reino Unido. Custo: reindexar quando a ficha técnica muda, porque o módulo `product-specs` não está nos eventos do índice.
- **B. Rota própria de catálogo com filtro no banco.** Sempre exata e sem reindexação. Mas a busca seria por palavra simples, sem tolerância a erro e sem contagem, a menos que fosse construída à parte.
- **C. Filtrar na página da loja**, carregando os 20 a 50 produtos. Barata, mas quebra quando o catálogo cresce e não serve às outras lojas. Descartada.

## O que foi decidido

### Medida (chamada minha, o responsável pode corrigir)

O filtro "Medida" lista as medidas montadas reais, no formato `C × L × A cm` (ex.: `8 × 8 × 3 cm`), com o comprimento primeiro, como está na ficha. O valor vem de `assembled_length_cm`, `assembled_width_cm` e `assembled_height_cm` resolvidos por variante. Uma variante sem as três medidas não entra no filtro. A ordem dos valores é pelo volume, do menor para o maior.

### Documento do índice

Campos novos no índice `product`, todos `keyword` em lista, filtráveis, com contagem (`facetable`) e retornáveis:

- `material`, `color`, `window_type`: rótulos dos Atributos, resolvidos para cada variante (o valor da variante, ou o do produto quando a variante não tem um), sem repetição.
- `size`: as medidas no formato acima, uma por variante, sem repetição.

Os rótulos também entram no texto buscável, com peso 2 (como `option_values`), para "kraft com visor" achar pelo texto. Um Atributo com status "a revisar" não entra no índice.

Um produto casa com um filtro quando **alguma** variante tem aquele valor. Dois valores do mesmo filtro são "ou" (Kraft ou Duplex), e filtros diferentes são "e" (Kraft e Com visor).

### Reindexação

O índice reindexa o produto quando:
- a ficha técnica do produto ou de uma variante é gravada;
- um Atributo muda de rótulo ou de status, e aí reindexam todos os produtos que o usam.

Isso funciona disparando um evento próprio (ex.: `product-spec.updated` com o id do produto) dos workflows de gravação de `product-specs`, e incluindo esses eventos na lista do índice, com `resolve_ids` mapeando para o produto. Os TODOs que já existem em `product.ts` (price lists, vínculo de canal e categoria em lote) continuam fora.

### Língua

A opção `language` do provider vem do perfil da loja (`pt-BR` → `portuguese`). Uma migração nossa cria `medusa_search_portuguese` com `unaccent` e `portuguese_stem`, no mesmo molde da migração do provider. Se a extensão `unaccent` faltar, usa só `portuguese` e registra o aviso, como faz o provider. A busca "caixas" encontra "caixa", e "ovo de colher" encontra "Ovo de Colher".

### Loja — `/produtos` e `/categoria/[slug]`

- URL com os filtros como parâmetros em português: `?q=`, `categoria=`, `medida=`, `material=`, `cor=`, `visor=`, `ordem=` (`relevancia|menor-preco|maior-preco|novidades`) e `page=` (o parâmetro de paginação da 2b continua). Um filtro com vários valores repete o parâmetro. Os valores são os slugs dos Atributos e, para medida, `8x8x3`.
- **Celular:** um botão "Filtrar (N)" abre um painel que vem de baixo, com os grupos de filtro e "Ver N produtos". **Desktop:** coluna de filtros à esquerda. Os filtros escolhidos aparecem como chips removíveis acima da grade, com "Limpar filtros".
- **Contagens (chamada minha):** cada grupo é contado ignorando a própria escolha e aplicando as dos outros grupos. Com Kraft escolhido, "Duplex (4)" quer dizer 4 produtos Duplex que atendem aos outros filtros, ou seja, o que o cliente ganha ao marcar também Duplex. Isso pede uma consulta a mais por grupo com escolha, feita em paralelo. Um valor com zero some, a menos que esteja escolhido. Em cada grupo, a contagem do valor que já está escolhido é igual ao número de produtos que ele traz para o resultado.
- **Card (chamada minha):** do índice vêm só os ids, a ordem e as contagens. Os cards são montados como na 2b (`catalog-card`, com preço, medida, selo de atacado e esgotado), a partir desses ids. A ordenação por preço usa o preço indexado.
- **Preço indexado em dia (chamada minha):** as price lists (promoções) não emitem eventos para o índice. Um job agendado reindexa todos os produtos a cada hora. Com 20 a 50 produtos o custo é pequeno, e a ordem por preço fica no máximo 1 hora atrás de uma promoção.
- Sem resultado: "Nenhum produto encontrado" com os filtros escolhidos e os botões "Limpar filtros" e "Ver todos os produtos".
- A consulta ao índice é feita no servidor (Server Component), com a chave publicável. Revalida a cada 300 s como o resto do catálogo. Um erro no índice mostra o catálogo sem filtros (a listagem atual da 2b) com o aviso "A busca está indisponível agora", registrado com `console.error`.

### Cabeçalho

- Um campo de busca no cabeçalho (ícone no celular, que abre o campo) envia para `/produtos?q=`. Sem sugestões enquanto digita.

### SEO

- `title` com o modelo `%s | Yespack` (o nome vem do perfil da loja) e description própria em todas as páginas da loja.
- `canonical` em todas as páginas. `/produtos` com filtros, ordem ou texto de busca leva `noindex, follow` e canonical para `/produtos` sem parâmetros. A paginação sem filtros é indexável e tem o próprio canonical (`?page=2`).
- Página do produto: JSON-LD `Product` com nome, imagens, descrição, SKU, marca (nome da loja) e `AggregateOffer` (`lowPrice` e `highPrice` do preço unitário das variantes em BRL, sem atacado, `offerCount` e `availability` pelo estoque). Sem `aggregateRating` nem `review`. Mais um `BreadcrumbList` (Início › Categoria › Produto).
- Página da categoria: `BreadcrumbList`. Home: `Organization` (nome, logo, URL) e `WebSite` com `SearchAction` para `/produtos?q={search_term_string}`.
- Open Graph e Twitter Card com a imagem principal do produto, ou com a `opengraph-image.png` da loja.
- `sitemap.ts`: só produtos publicados e categorias ativas (hoje lista o que a API devolve). `robots.ts`: bloquear também `/produtos?*q=` para não indexar páginas de busca.
- Imagens: `next/image` com `remotePatterns` vindo de uma variável de ambiente com a origem dos arquivos (backend local hoje, S3/CloudFront na Fase 5), `sizes` certo na grade e na galeria, e `priority` só na primeira imagem do produto.

### Conferência de Cor e Visor (backend + admin)

- Uma opção de produto é "de Atributo" quando o título dela, sem acento e em minúsculas, é `cor` (lista `color`) ou `visor` (lista `window_type`). Os títulos ficam no perfil da loja, para outras lojas usarem outros nomes (chamada minha).
- **Backend:** ao criar ou alterar um produto (e ao criar ou alterar opções e valores de opção), cada valor de uma opção de Atributo tem de ser igual, sem diferença de maiúsculas e acentos, ao rótulo de um Atributo **ativo** daquela lista. Senão o pedido é recusado com mensagem em pt-BR: `A cor "Azul petróleo" não está na lista de Atributos. Cadastre em Atributos ou escolha um valor da lista.` O valor gravado é o rótulo da lista, como está lá.
- **Admin:** um widget na página do produto lista as opções Cor/Visor e, para cada valor, um seletor com os rótulos ativos da lista. Ele avisa quando um valor gravado antes desta parte não está na lista e permite trocá-lo pelo da lista.
- **Cor da opção e cor da ficha técnica (chamada minha):** a opção manda. Ao gravar uma opção Cor/Visor válida, a ficha técnica da variante recebe o mesmo Atributo (cópia na gravação). Na ficha técnica da variante, o campo fica só leitura no widget, e `POST /admin/products/:id/specs` recusa uma cor/visor diferente da opção, com mensagem em pt-BR. Variantes que já existem, onde as duas diferem ou o valor está fora da lista, não são mexidas. O filtro segue a ficha técnica até o responsável corrigir pelo widget, que mostra o aviso.
- **Atributo renomeado, desativado ou apagado (chamada minha):** renomear atualiza os valores de opção que usam o rótulo antigo e reindexa os produtos atingidos, num só workflow. Passar para "a revisar" ou apagar um Atributo em uso (por opção ou ficha técnica) é recusado com a lista dos produtos que o usam, para o responsável trocar antes.
- Produtos que já existem com valores fora da lista não são alterados por migração. O widget mostra o aviso e o responsável corrige.

## Deixado para quem constrói

- Os nomes dos componentes e a divisão de arquivos na loja e no backend.
- Qual hook ou passo de workflow do Medusa usar para recusar a opção inválida (o requisito é recusar antes de gravar, em todas as rotas do admin que mudam opções).
- O texto exato das mensagens que este documento não fixa, seguindo o tom da 2b.
- O número de produtos por página (a 2b usa o atual).
- Testes: integração do backend para o índice (filtro, contagem, língua, reindexação ao gravar a ficha) e para a recusa de Cor/Visor; testes da loja para a leitura e a escrita dos parâmetros da URL, o painel de filtros e o JSON-LD.
