# Manual da marca Yespack

Versão navegável, com todos os componentes: [`manual.html`](./manual.html) (abre offline).
Para regenerar: `pnpm --filter @facilecommerce/ui build:manual`.

A fonte dos valores é `packages/ui/tokens/yespack.json`. Mudou um valor lá, rode
`build:themes` e `build:manual`.

## Posicionamento e slogan

Posicionamento: "embalagem bonita que valoriza a sua marca, com preço de fábrica".
Público principal: pequeno empreendedor (doceria, loja, presente) que compra no
varejo e no atacado.

Slogan: *"Embalagens que valorizam o seu produto."*

A identidade é só para o e-commerce por enquanto: sem CMYK, Pantone ou arquivos
para gráfica.

## Logo

Arquivos em [`logo/`](./logo).

| Versão | Arquivo | Quando usar |
| --- | --- | --- |
| Horizontal com slogan | `yespack-horizontal-slogan.svg` | Principal |
| Horizontal | `yespack-horizontal.svg` | Cabeçalho e espaços baixos |
| Ícone | `yespack-icone.svg` | Favicon, avatar, ícone de app |
| Monocromática escura | `yespack-mono-escuro.svg` | Uma cor só, em fundo claro |
| Monocromática branca | `yespack-mono-branco.svg` | Fundo escuro |

- **Área de proteção:** um espaço livre igual à altura do "Y" nos quatro lados.
- **Tamanho mínimo:** ícone com 24px; horizontal com 120px de largura.
- **Proibido:** distorcer, trocar cores, girar, aplicar sobre foto sem contraste.

O letreiro é Archivo (peso 900, largura 85) e o slogan é Inter 500, em contorno.
A fonte do slogan difere um pouco da do arquivo original em imagem.

## Cores

Direção "Fábrica confiável": fundo branco, superfícies cinza-claras frias. Só tema claro.
Há escalas de 50 a 950 para verde, azul e cinza frio.

| Cor | Hex | Papel |
| --- | --- | --- |
| Verde do logo (green-500) | `#12A84B` | Logo |
| `primary` | `#0D843B` | Ação principal (comprar) |
| `wholesale` / `wholesale-muted` | `#0B6C32` / `#EDFBF2` | Atacado: selos, faixas, "faltam N" |
| Azul (`ring`) | `#1D6FE0` | Links, informação e foco |
| Cinza-chumbo (`foreground`) | `#1E2B3A` | Texto |
| `muted-foreground` | `#4F5D71` | Texto de apoio |
| `background` | `#FFFFFF` | Fundo |
| `secondary` / `accent` | `#EFF2F6` | Superfícies e hover |
| `muted` | `#F7F9FB` | Superfície cinza-clara |
| `border` / `input` | `#DFE4EB` / `#8692A5` | Divisórias / borda de campos |
| `success` | `#0B6C32` | Sucesso |
| `warning` | `#95560A` | Atenção |
| `destructive` | `#C42B2B` | Erro e ação destrutiva |

Contraste mínimo WCAG AA: texto 4,5:1; texto grande e elementos gráficos 3:1.
Não usar texto em estilo de link (`text-ring`) sobre `secondary` ou `accent`
(cerca de 4,25:1).

## Tipografia

Títulos, botões e preços em **Archivo**; corpo em **Inter** (Google Fonts, servidas
pela própria loja). Preços com números tabulares.

| Estilo | Fonte | Tamanho / linha | Peso |
| --- | --- | --- | --- |
| Título | Archivo | 36 / 40px | 800 |
| Subtítulo | Archivo | 20 / 28px | 700 |
| Corpo | Inter | 16 / 24px | 400 |
| Legenda | Inter | 12 / 16px | 400 |
| Preço | Archivo | 18 / 28px | 700 |
| Preço de atacado | Archivo | 14 / 20px | 700 |

## Espaçamento, forma e ícones

- Espaçamento em base 4px. Foco no celular, com os breakpoints padrão do Tailwind.
- Raio base de 6px (selos 4px, cards 8px).
- Sombras mínimas: bordas finas no lugar de sombras pesadas.
- Ícones Lucide, traço de 2px, tamanhos 16, 20 e 24.

## Fotos de produto

- Fundo claro neutro.
- Proporção 1:1 na listagem.
- Foto da caixa montada, mais detalhe do visor e do material.
- Imagens e produtos de exemplo levam o rótulo `[FICTÍCIO]`.
- Nada de imagens de terceiros.

## Tom de voz

Direto, próximo e confiável, em pt-BR.

| Situação | Exemplo |
| --- | --- |
| Botão | "Adicionar ao carrinho" |
| Erro | "Não foi possível calcular o frete. Confira o CEP e tente de novo." |
| Estado vazio | "Seu carrinho está vazio. Veja as caixas disponíveis." |
| Atacado | "Faltam 4 caixas para o preço de atacado." |

**Proibido:** urgência falsa ("só hoje!"), avaliação ou oferta inventada, imagens
ou textos reais de terceiros.

## Atacado

O preço é por caixa. O atacado conta por variante: modelos, tamanhos ou cores
diferentes não se somam. As faixas são configuradas no admin e a última pode ser aberta.
