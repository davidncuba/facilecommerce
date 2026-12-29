# Identidade visual e design system: MakeCub

**Data:** 2026-12-29 · **Status:** aprovado pelo responsável em 2026-12-29 · **Fase do roadmap:** antecipa a parte de marca da Fase 7 (loja UK)

## Intenção

A MakeCub é a segunda marca da plataforma: produtos personalizados feitos por impressão 3D, sob encomenda, na Grã-Bretanha. O responsável quer a identidade completa antes da loja, no mesmo processo da Yespack. O negócio está em `docs/brand/makecub/MAKECUB_UK_PLANO_COMPLETO.md`.

**Público:** consumidores que compram presentes, pequenos negócios, clubes e eventos.
**Slogan:** *"You design it. We make it."* **Tom:** britânico, amigável, direto e confiante.

## Objetivos

1. Logo em vetor com todas as versões de uso.
2. Cores, tipografia, espaçamento, cantos, sombras, ícones, fotos e tom de voz definidos.
3. Tema `makecub` em `packages/ui`, usando os mesmos componentes da Yespack.
4. Manual da marca navegável em `docs/brand/makecub/`, gerado dos mesmos valores do código.

## Não objetivos

- Loja `apps/store-makecub`, backend, configurador, editor 3D e motor CAD.
- Mascote: um urso foi mostrado como ideia, mas não foi aprovado.
- Material para gráfica (CMYK, Pantone, embalagem), fontes pagas e tema escuro.
- Registro de domínio e pesquisa de conflito de marca, que são do responsável.

## Anti-objetivos (seria falha mesmo funcionando)

- Mudar a aparência ou os textos da Yespack.
- Valores do manual diferentes dos valores do código.
- Contraste abaixo de WCAG AA.
- Parecer loja de filamento ou marca de brinquedo.
- Texto em português na interface ou no manual da MakeCub.

## Abordagens consideradas

1. **Generalizar o que existe para várias marcas (recomendada).** Cada marca fornece seus dados, e os geradores e testes rodam para todas. Exige mexer em código que já funciona, protegido pela regra de a Yespack não mudar.
2. **Copiar os geradores e o manual para a MakeCub.** Mais rápido agora, mas cada correção passa a ser feita duas vezes.
3. **Repositório separado, como sugere o plano da MakeCub.** Isola tudo, mas perde os componentes prontos e contraria a arquitetura aprovada (`docs/architecture.md`), que já separa backend, banco e frontend por loja.

## Decisões do responsável

**Logo: direção A, "Cubo M"** (`docs/brand/makecub/estudos/logo-direcoes.png`). O `image.png` é só rascunho.
- A frente do cubo forma um M; a tampa solta é a face de cima.
- Letreiro `makecub.` em minúsculas, na fonte Outfit 700; o ponto final é um cubinho (hexágono).
- M e letreiro em azul-marinho; tampa e ponto em coral.
- Versão invertida, mostrada no mesmo estudo: M branco e tampa lilás sobre azul-marinho. O horizontal invertido segue a mesma regra, com letreiro branco e ponto lilás.

Geometria do esboço, com traço de 10 da mesma cor e junção arredondada:
- M: `-81,-42 0,5 81,-42 81,48 46,68 46,26 0,53 -46,26 -46,68 -81,48`
- Tampa: `0,-101 74,-58 0,-15.5 -74,-58`

**Loja: estilo 1, "Estúdio claro"** (`docs/brand/makecub/estudos/estilos-loja.png`), com a linha de medida em mm do estilo 3 na prévia do produto.
- Fundo quase branco, área do produto em lilás suave, painel branco com borda fina e sombra leve.
- Coral só na ação principal, com texto azul-marinho.
- Títulos em Outfit e textos em Figtree, ambas gratuitas.

**Preço por quantidade:** só somam peças iguais. Nomes ou desenhos diferentes contam como itens diferentes: 25 chaveiros com 25 nomes não recebem o desconto de 25 unidades.

**Escopo desta entrega:** só a marca. O site da MakeCub será feito em outra sessão, a partir deste material.

## Cores

| Cor | Hex | Papel |
| --- | --- | --- |
| Azul-marinho | `#252B45` | Texto, logo, opção selecionada |
| Lilás | `#B8CBFF` | Cor de apoio e superfícies |
| Coral | `#FF9B80` | Ação principal, tampa do logo |
| Claro | `#F7F8FC` | Fundo |

- Contraste do azul-marinho: 13,1:1 sobre o claro, 8,6:1 sobre o lilás e 6,8:1 sobre o coral.
- Branco sobre coral dá só 2,05:1 e é proibido.
- Links e foco usam um tom escuro da escala lilás, com pelo menos 4,5:1 sobre o fundo.
- Erro usa um vermelho escuro, claramente diferente do coral, sempre com texto ou ícone.
- Escalas 50 a 950 para lilás, coral e neutro (família do azul-marinho). Os quatro valores acima aparecem exatos nelas.

## Entregáveis

**Logo**, em `docs/brand/makecub/logo/`:
- horizontal com slogan, horizontal, horizontal invertido, ícone, ícone invertido, monocromática escura e monocromática branca, em SVG com letras em contorno, mais PNGs de conferência;
- favicon (SVG e ICO) colorido em fundo transparente, ícones de 180 e 512px na versão invertida sobre azul-marinho e imagem de compartilhamento de 1200×630. Como a loja ainda não existe, ficam em `docs/brand/makecub/app/`;
- área de proteção, tamanho mínimo e usos proibidos. No tamanho mínimo, o vão entre a tampa e o M precisa continuar visível.

**Tema:** `packages/ui/tokens/makecub.json` e o CSS gerado. Raio base de 10px, que resulta em 12px nos cards e 16px nos painéis.

**`packages/ui` para várias marcas:**
- Escalas de cor com nomes definidos por marca. Hoje só aceita verde, azul e neutro.
- Geradores de logo e manual rodando para todas as marcas.
- Textos dos componentes configuráveis, com o português atual como padrão. A MakeCub usa en-GB e GBP.
- Os testes de sincronia, contraste e logo cobrem as duas marcas.

**Componentes novos**, vistos na tela aprovada e neutros de marca:
- seletor de cor: só amostras, como na tela aprovada, com o nome da cor escolhida ao lado do rótulo ("Colour: Navy") e nome acessível em todas;
- grupo de opções (ex.: Standard / With NFC);
- linha de medida em mm.

**Manual**, `README.md` e `manual.html`, em inglês britânico: logo e usos, cores com contraste, tipografia, espaçamento, ícones, componentes, preço por quantidade, fotos, tom de voz e uma tela de exemplo com o chaveiro de nome.

## Restrições

- O CSS do tema, os logos e o conteúdo (`<body>`) do manual da Yespack ficam idênticos byte a byte depois da generalização. O CSS embutido no manual pode ganhar só as classes dos componentes novos.
- Textos pt-BR e chamadas atuais dos componentes na loja Yespack continuam funcionando sem alteração.
- Contraste mínimo: 4,5:1 em texto; 3:1 em texto grande e elementos gráficos necessários. Seletores funcionam por teclado.
- Produtos e preços de exemplo marcados `[SAMPLE]`. Nada de avaliação, urgência ou alegação inventada; "Made to order in Great Britain" só quando for verdade.
- Nada de publicação externa sem aprovação.
- A Fase 2c da busca está em andamento na mesma branch: não tocar em `apps/backend` nem misturar commits.

## Escolhas do Claude, para conferir

- Trabalho neste repositório, apesar de o plano da MakeCub sugerir outro.
- Seguir os códigos de cor escritos no rascunho, não os tons desenhados.
- Manual em inglês, para poder ser enviado a designers no Reino Unido.
- Os três componentes novos entram agora, porque definem a cara da tela aprovada.

- Ícones de app na versão invertida, que aparece no estudo do logo.

## Deixado para o builder

- Tons intermediários das escalas e cores de sucesso, aviso e atacado, dentro das regras de contraste.
- Ajuste óptico do logo (espaço entre letras, vão da tampa, tamanho do ponto) sem mudar a ideia.
- Como organizar os dados de cada marca e a API dos textos dos componentes.

## Aceite

- `build:themes`, `build:brand` e `build:manual` geram as duas marcas, e testes, lint e typecheck passam.
- A loja Yespack compila e nada muda visualmente nela.
- O manual da MakeCub abre offline e foi conferido em celular e desktop.
