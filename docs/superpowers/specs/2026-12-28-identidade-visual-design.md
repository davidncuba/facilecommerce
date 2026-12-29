# Identidade visual e design system — Yespack

**Data:** 2026-12-28 · **Status:** aguardando aprovação final · **Fase do roadmap:** primeira entrega da Fase 2 (`packages/ui`)

## Intenção

A Yespack não tem identidade visual definida, só um logo em PNG. O responsável quer uma
identidade completa e um design system que deixe a loja "100% padronizada" e fique salva
como referência oficial. O design system é a base de todas as telas da Fase 2.

**Posicionamento (aprovado pelo responsável):** "embalagem bonita que valoriza a sua
marca, com preço de fábrica". Público principal: pequeno empreendedor (doceria, loja, presente)
que compra no varejo e no atacado. O slogan existente continua: *"Embalagens que valorizam o
seu produto."*

## Objetivos

1. Logo redesenhado em vetor, fiel ao atual, com todas as versões de uso.
2. Fundamentos definidos: cores, tipografia, espaçamento, cantos, sombras, ícones, fotos e tom de voz.
3. Componentes base da loja seguindo esses fundamentos.
4. Um único conjunto de valores (tokens) usado pelo manual e pelo código. Mudar uma cor num lugar muda em todo lugar.
5. Manual visual navegável para consulta e para mostrar a terceiros.

## Não objetivos

- Criar marca, símbolo ou nome novos. O logo atual é a base.
- Construir as páginas finais da loja (home, produto, carrinho...). Isso é o restante da Fase 2, que vai reescrever todas as telas com este design system.
- Material impresso (etiqueta, impressão na caixa, cartão). A identidade é só para o e-commerce por enquanto: sem CMYK, Pantone ou arquivos para gráfica.
- Fotos de produto reais (dependem do responsável). Até chegarem, usar imagens marcadas como `[FICTÍCIO]`.
- Fontes pagas.

## Anti-objetivos (seria falha mesmo funcionando)

- Valores do manual diferentes dos valores do código.
- Contraste abaixo de WCAG AA (texto 4.5:1, textos grandes e elementos gráficos 3:1).
- Loja com cara de "shadcn padrão", sem a personalidade da marca.
- Tema da Yespack misturado à base comum, de modo que a loja UK não consiga ter outro tema.

## Abordagens consideradas

1. **Marca + tokens no código + manual navegável (escolhida).** Tudo é gerado a partir dos mesmos tokens. O logo é vetorizado com fidelidade ao atual.
2. **Só o manual agora, código depois.** Mais rodadas de ajuste visual, mas o trabalho acontece em duas etapas e corre o risco de o manual e o código divergirem.
3. **Marca nova.** Descartada: já existe logo com cores e o pedido é padronizar.

## Decisões tomadas

**Direção visual A, "Fábrica confiável"**, escolhida pelo responsável entre três opções:
- Fundo branco e superfícies cinza-claras frias.
- Títulos em **Archivo**, com peso forte, coerente com o letreiro grosso do logo. Corpo em **Inter**. Ambas do Google Fonts, servidas via `next/font` (self-host, sem chamada externa).
- Cantos retos discretos (raio base ≈ 6px). Sombras mínimas: bordas finas no lugar de sombras pesadas.
- **Verde** = ação principal (botão comprar) e atacado (selos, faixas, "faltam N"). **Azul** = links, informação e foco. **Cinza-chumbo** (o do slogan) = texto.
- Referência de cores, amostradas a olho no PNG: verde ≈ `#12A84B`, azul ≈ `#1D6FE0`, chumbo ≈ `#1E2B3A`. Os valores finais saem da vetorização e do ajuste de contraste.

**Onde fica salvo:**
- `docs/brand/yespack/`: manual em texto (`README.md`) e os arquivos do logo (SVG mestre e exportações).
- `packages/ui/`: pacote compartilhado com os componentes base (shadcn/ui) e a estrutura de temas.
  - Base comum: tokens semânticos sem cor de marca.
  - Tema por loja em arquivo próprio, por exemplo `packages/ui/themes/yespack.css`. A loja UK terá o dela.
- `apps/store-yespack` passa a consumir `packages/ui` com o tema `yespack`.
- O manual visual navegável é publicado como página privada (artifact) e gerado a partir dos mesmos tokens.

**Regras de venda que os componentes refletem** (já decididas no design da plataforma):
- O preço é por caixa: uma caixa é uma unidade.
- O atacado conta por variante. Quantidades de modelos, tamanhos ou cores diferentes não se somam.
- As faixas usam o preço por quantidade nativo do Medusa. A quantidade de faixas é variável e configurada no admin, então os componentes aceitam N faixas.
- A Yespack é fabricante (`YESPACK_PROJETO.md`), então "preço de fábrica" é uma afirmação verdadeira.

## Entregáveis

**Logo**
- SVG mestre redesenhado. Corrigir no redesenho: o check invadindo a caixa e o serrilhado; o fundo deve ser transparente.
- Versões:
  - horizontal com slogan;
  - horizontal sem slogan;
  - só o ícone (caixa com check);
  - monocromática escura;
  - monocromática branca, para fundo escuro.
- Favicon (SVG + ICO 32px), ícones de app (180px e 512px) e imagem de compartilhamento padrão (OG, 1200×630).
- Área de proteção, tamanho mínimo e usos proibidos (distorcer, trocar cores, aplicar sobre foto sem contraste).

**Fundamentos**
- Cores:
  - escala 50–950 para verde, azul e neutros (cinza frio);
  - tokens semânticos no formato do shadcn: background, foreground, primary, secondary, muted, accent, destructive, border, input, ring, e mais success, warning e `wholesale` (atacado);
  - tabela de contraste com cada combinação de texto e fundo usada.
- Tipografia:
  - escala de tamanhos, pesos e alturas de linha para título, subtítulo, corpo, legenda, preço e preço de atacado;
  - números tabulares nos preços.
- Espaçamento em base 4px, raios, sombras, larguras de layout e breakpoints, com foco no celular.
- Ícones: Lucide (padrão do shadcn), traço e tamanho padronizados.
- Fotos de produto:
  - fundo claro neutro, proporção fixa (1:1 na listagem);
  - foto da caixa montada mais foto de detalhe do visor e do material;
  - regra para placeholders `[FICTÍCIO]`.
- Tom de voz: direto, próximo e confiável, em pt-BR, com exemplos de botão, erro, vazio e atacado. Nada de urgência falsa ("só hoje!") nem avaliação inventada.

**Componentes base** (em `packages/ui`, com estados hover, foco, desabilitado e erro):
- botão (principal, secundário, contorno, texto, destrutivo);
- campo, select e seletor de quantidade com mínimo e múltiplo;
- selo/badge, incluindo o selo de atacado;
- card de produto;
- tabela de faixas de atacado;
- indicador "faltam N para o atacado";
- preço (normal, de atacado, riscado);
- alerta e toast;
- cabeçalho e rodapé da loja;
- esqueleto de carregamento.

**Manual visual** (página navegável): logo e usos, paleta com contraste, tipografia, espaçamentos, todos os componentes em todos os estados e uma tela de exemplo (listagem e produto) montada só com o design system.

## Restrições

- **Não existe site no ar**, então nada das telas do starter precisa ser preservado. Este trabalho já aplica a marca na loja inteira: tema, fontes, cabeçalho e rodapé novos. Na Fase 2, todas as páginas serão reescritas com os novos componentes. Os estilos e o preset do starter (`@medusajs/ui-preset`) podem ser removidos conforme as páginas forem substituídas. Até lá, a loja só precisa continuar funcionando: listar, ver produto, carrinho e checkout.

- A loja atual usa Tailwind 3. O shadcn atual usa Tailwind 4. Migrar a loja para a versão que o shadcn suporta faz parte deste trabalho (já previsto no roadmap).
- Os tokens precisam funcionar como variáveis CSS do tema do shadcn, para que trocar de loja seja trocar um arquivo de tema.
- Acessibilidade WCAG AA como mínimo. Se o verde exato do logo não der contraste com texto branco, o botão usa um tom mais escuro da mesma escala, e o logo mantém o tom original.
- Nada de imagens ou textos reais de terceiros. Fotos de exemplo marcadas `[FICTÍCIO]`.
- Regras de segurança do projeto: nada de segredos, nenhuma publicação externa sem aprovação. O manual é privado.

## Deixado para o builder

- Tons exatos de cada escala e a escala tipográfica, dentro das decisões acima e das regras de contraste.
- Estrutura interna do `packages/ui` e a forma de distribuir os temas, desde que a base não carregue a marca.
- Técnica de vetorização do logo (redesenho manual em SVG), desde que fique visualmente fiel.
- Ferramenta de geração do manual a partir dos tokens.
- *(decisão do Claude)* Além da página privada, o manual também é gerado como arquivo HTML autocontido em `docs/brand/yespack/manual.html`, para enviar a um designer ou gráfica sem precisar de conta.
