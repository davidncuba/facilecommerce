# Identidade visual e design system Yespack — Plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Entregar a identidade visual da Yespack (logo em vetor, fundamentos, componentes e manual) num pacote compartilhado `packages/ui` com um tema por loja, e aplicar esse tema na loja `apps/store-yespack`.

**Architecture:**
- Os tokens de cada loja vivem num único JSON, `packages/ui/tokens/<loja>.json`. Um gerador escreve a partir dele o CSS do tema (variáveis no formato do shadcn), que fica versionado. Um teste falha se o CSS estiver dessincronizado do JSON ou se algum par de contraste ficar abaixo de AA.
- A base comum (`packages/ui/src/styles/base.css`) só mapeia variáveis para utilitários do Tailwind 4 e não contém nenhuma cor de marca.
- O manual é HTML estático, renderizado a partir dos componentes reais com `react-dom/server` e o CSS compilado. Assim, o manual e o código não divergem.

**Tech Stack:**
- pnpm workspaces e turbo
- Tailwind CSS 4 (`@tailwindcss/postcss`, `@tailwindcss/cli`)
- shadcn/ui (CLI atual, modo monorepo), Radix, `class-variance-authority`, lucide-react
- Next.js 16.5.1 e React 19.3.1, já presentes no repositório
- Vitest com Testing Library e jsdom
- `opentype.js` (letreiro em contorno), `sharp` (rasterização) e `png-to-ico` (favicon)

**Spec:** `docs/superpowers/specs/2026-12-28-identidade-visual-design.md`

## Global Constraints

- Direção visual A, "Fábrica confiável": fundo branco, superfícies cinza-claras frias, bordas finas no lugar de sombras pesadas, raio base ≈ 6px.
- Títulos em **Archivo**, corpo em **Inter**, ambas do Google Fonts. Na loja, servidas por `next/font/google` (self-host, sem chamada externa em runtime).
- Verde = ação principal e atacado. Azul = links, informação e foco (`ring`). Cinza-chumbo = texto.
- Referências de cor: verde ≈ `#12A84B`, azul ≈ `#1D6FE0`, chumbo ≈ `#1E2B3A`.
- O logo mantém o tom original. Componentes usam o tom da escala que der contraste.
- Contraste mínimo WCAG AA: texto 4.5:1; texto grande (≥ 24px, ou ≥ 18.66px em negrito) e elementos gráficos 3:1.
- Só tema claro. Nenhuma variante `.dark` é entregue (fora do spec).
- A base em `packages/ui/src/styles/base.css` e os componentes não carregam nenhuma cor nem fonte de marca: tudo vem de variáveis CSS do tema.
- Tokens semânticos obrigatórios:
  - os do shadcn: `background`, `foreground`, `card`, `card-foreground`, `popover`, `popover-foreground`, `primary`, `primary-foreground`, `secondary`, `secondary-foreground`, `muted`, `muted-foreground`, `accent`, `accent-foreground`, `destructive`, `destructive-foreground`, `border`, `input`, `ring`;
  - os extras: `success`, `success-foreground`, `warning`, `warning-foreground`, `wholesale`, `wholesale-foreground`, `wholesale-muted`.
- Escalas 50–950 (50, 100, 200 … 900, 950) para `green`, `blue` e `neutral` (cinza frio).
- Espaçamento em base 4px. O foco é o celular, com breakpoints padrão do Tailwind.
- Ícones: lucide-react, traço 2px (padrão), tamanhos 16/20/24.
- Preço por caixa. Atacado por variante, sem somar modelos diferentes. N faixas, a última pode ser aberta (`maxQuantity: null`).
- Texto de interface em pt-BR. Moeda BRL formatada `pt-BR` (`R$ 2,50`), com números tabulares nos preços.
- Proibido: urgência falsa ("só hoje!"), avaliações ou ofertas inventadas, imagens ou textos reais de terceiros. Fotos de exemplo levam o rótulo `[FICTÍCIO]`.
- Nada de material para impressão (CMYK, Pantone, PDF de gráfica).
- Não existe site no ar: as telas do starter não precisam ser preservadas visualmente, só continuar funcionando (listar, ver produto, carrinho, checkout).
- Regras do projeto (`AGENTS.md`):
  - nenhum segredo no Git;
  - nunca ler arquivos `.env*`;
  - nenhuma publicação externa sem aprovação;
  - não tocar nos containers do FacilWork.

## Review Focus

1. **Quantidade digitada inválida** (vazio, 0, negativa, decimal, texto, abaixo do mínimo, fora do múltiplo). O seletor deve normalizar para o menor valor válido ≥ mínimo e múltiplo do passo, sem travar nem aceitar valor inválido. Teste na Task 4.
2. **Faixas de atacado fora de ordem, com a última aberta, ou quantidade exatamente no limite** (ex.: `minQuantity: 50` com qtd 50). A faixa certa deve ser escolhida e "faltam N" deve ser exato. Teste na Task 4.
3. **Produto sem imagem ou com nome muito longo.** O card mostra um placeholder neutro e corta o nome em 2 linhas, sem quebrar o layout. Teste na Task 4.
4. **Preços com casas extras ou zero** (`2.105`, `0`). A formatação deve ser `R$ 2,11` e `R$ 0,00`, e o preço de atacado não pode aparecer quando for igual ou maior que o preço normal. Teste na Task 4.
5. **Vazamento da marca para a base.** `base.css` ou um componente contendo hex de cor ou nome de fonte da Yespack quebraria a loja UK. Teste na Task 1 (varredura) e na Task 3.

---

### Task 1: Pacote `@facilecommerce/ui`, tokens e tema gerado

**Files:**
- Modify: `pnpm-workspace.yaml` (incluir `packages/**`), `.github/workflows/ci.yml` (passo de testes do pacote)
- Create: `packages/ui/package.json`, `packages/ui/tsconfig.json`, `packages/ui/vitest.config.ts`, `packages/ui/eslint.config.mjs`
- Create: `packages/ui/tokens/schema.ts`, `packages/ui/tokens/yespack.json`
- Create: `packages/ui/scripts/build-themes.ts`, `packages/ui/src/lib/contrast.ts`
- Create (gerado e versionado): `packages/ui/src/themes/yespack.css`
- Create: `packages/ui/src/styles/base.css`
- Test: `packages/ui/src/__tests__/tokens.test.ts`, `packages/ui/src/__tests__/contrast.test.ts`

**Interfaces:**
- Produces:
  - O pacote `@facilecommerce/ui` com os exports `./styles/base.css`, `./themes/*` (ex.: `@facilecommerce/ui/themes/yespack.css`), `./components/*` e `./lib/*`.
  - Os scripts do pacote:
    - `build:themes`
    - `test` (vitest run)
    - `lint`
    - `typecheck`
  - O tipo `StoreTokens` (zod) em `tokens/schema.ts`, com os campos:
    - `name: string`
    - `colors.scales.{green,blue,neutral}` mapeando os passos 50…950 para hex
    - `colors.semantic` mapeando cada token obrigatório para hex
    - `fonts.{heading,body}` (nome da família)
    - `radius.base` (px)
    - `shadows.{sm,md}`
    - `contrastPairs: {fg: string; bg: string; kind: "text" | "large" | "graphic"}[]` (nomes de tokens semânticos)
  - `contrastRatio(hexA: string, hexB: string): number` em `src/lib/contrast.ts` (fórmula de luminância relativa da WCAG 2.x).
  - O CSS gerado define, em `:root`, variáveis `--<token>` para cada token semântico, `--<escala>-<passo>`, `--font-heading`, `--font-body`, `--radius` e `--shadow-sm` e `--shadow-md`. A loja sobrescreve `--font-heading` e `--font-body` com as variáveis do `next/font`.
  - `base.css` contém: `@import "tailwindcss"`, um bloco `@theme inline` que mapeia `--color-<token>: var(--<token>)` para todos os tokens e escalas, `--font-heading`, `--font-sans` (= body), `--radius-*` derivados de `--radius` e `@source "../components"`.

- [ ] **Step 1: Escrever os testes que falham**
  - `tokens.test.ts`:
    - `yespack.json passa no schema` (`StoreTokens.parse` sem erro).
    - `tema gerado está sincronizado`: rodar o gerador em memória e comparar com o conteúdo de `src/themes/yespack.css`.
    - `base.css não tem marca`: o conteúdo não casa `/#[0-9a-f]{3,8}\b/i` nem `/Archivo|Inter/`.
    - `o verde do logo está na escala`: `colors.scales.green` contém `#12A84B` (case-insensitive).
  - `contrast.test.ts`:
    - `contrastRatio("#FFFFFF", "#000000")` ≈ 21 (±0.01) e `contrastRatio("#777777", "#FFFFFF")` ≈ 4.48 (±0.01).
    - Para cada `contrastPairs` de `yespack.json`, a razão deve ser ≥ 4.5 (`text`) ou ≥ 3 (`large`/`graphic`).
    - `contrastPairs` precisa conter pelo menos `primary-foreground/primary`, `foreground/background`, `muted-foreground/background`, `muted-foreground/muted`, `wholesale-foreground/wholesale`, `wholesale/wholesale-muted`, `destructive-foreground/destructive` e `ring/background` (`graphic`).
- [ ] **Step 2:** Rodar `pnpm --filter @facilecommerce/ui test`. Esperado: FAIL (módulos inexistentes).
- [ ] **Step 3:** Criar o pacote, o schema, o `yespack.json` e o gerador.
  - O gerador (`tsx scripts/build-themes.ts`) lê todos os `tokens/*.json` e escreve `src/themes/<name>.css`, com o cabeçalho "gerado por build-themes — não editar".
  - Tons de `yespack.json`:
    - `green-500 = #12A84B`, `blue-500 = #1D6FE0` e `neutral-900 ≈ #1E2B3A` (chumbo).
    - Os demais passos são derivados com variação de luminosidade.
  - Tokens semânticos:
    - `primary` = o passo de verde que dá ≥ 4.5:1 com `primary-foreground` branco.
    - `ring` = azul.
    - `wholesale` = verde e `wholesale-muted` = verde-50.
  - Fontes: `heading: "Archivo"`, `body: "Inter"`. Raio: `radius.base: 6`.
- [ ] **Step 4:** Rodar `pnpm --filter @facilecommerce/ui build:themes && pnpm --filter @facilecommerce/ui test`. Esperado: PASS.
- [ ] **Step 5:** Adicionar ao `ci.yml` o passo `pnpm --filter @facilecommerce/ui test` antes dos testes do backend. Rodar `pnpm lint && pnpm typecheck` na raiz. Esperado: 0 erros.
- [ ] **Step 6:** Commit `feat(ui): pacote compartilhado, tokens da Yespack e tema gerado`.

### Task 2: Logo em vetor e exportações

**Files:**
- Create: `docs/brand/yespack/logo/source/yespack-logo-original.png` (referência: o PNG que o responsável forneceu; o controller entrega o caminho)
- Create: `docs/brand/yespack/logo/yespack-horizontal.svg`, `yespack-horizontal-slogan.svg`, `yespack-icone.svg`, `yespack-mono-escuro.svg`, `yespack-mono-branco.svg`
- Create: `packages/ui/scripts/build-brand-assets.ts`
- Create (gerado e versionado):
  - `docs/brand/yespack/logo/png/*.png` (renders de conferência, 1024px de largura);
  - `apps/store-yespack/src/app/icon.svg`, `apps/store-yespack/src/app/favicon.ico` (16/32/48), `apps/store-yespack/src/app/apple-icon.png` (180×180), `apps/store-yespack/public/icon-512.png`;
  - `apps/store-yespack/src/app/opengraph-image.png` (1200×630, substitui o `opengraph-image.jpg` do starter, que é removido junto com o `twitter-image.jpg`).
- Test: `packages/ui/src/__tests__/brand-assets.test.ts`

**Interfaces:**
- Consumes: as cores de `packages/ui/tokens/yespack.json` (Task 1). O verde e o azul do logo são `green-500` e `blue-500`. A cor do slogan é `neutral-900`.
- Produces: os SVGs acima, que a Task 5 usa no cabeçalho e no rodapé e a Task 6 usa no manual. O script `build:brand` em `packages/ui` gera todos os PNG e o ICO.

- [ ] **Step 1: Escrever os testes que falham** (`brand-assets.test.ts`):
  - Cada um dos 5 SVGs existe, tem `viewBox`, não contém `<image`, `<text` nem `font-family` (tudo em contorno) e só usa cores presentes em `yespack.json` (ou `#FFFFFF` na versão branca).
  - `yespack-icone.svg` tem viewBox quadrado.
  - Os PNGs gerados têm as dimensões exatas: 180×180, 512×512 e 1200×630 (ler com `sharp().metadata()`).
  - `favicon.ico` existe e tem mais de 0 bytes.
  - `opengraph-image.jpg` e `twitter-image.jpg` não existem mais.
- [ ] **Step 2:** Rodar `pnpm --filter @facilecommerce/ui test brand-assets`. Esperado: FAIL.
- [ ] **Step 3:** Redesenhar o símbolo em SVG à mão, fiel ao PNG de referência:
  - caixa isométrica com as faces de cima e esquerda verdes e a direita azul;
  - na face azul, um "C" vazado e o check verde.
  - Corrigir o check, que no original invade a caixa, e o serrilhado. Fundo transparente.
  - O letreiro "YES" (verde) "PACK" (azul) é convertido em contorno com `opentype.js` a partir do Archivo Black ou do Archivo peso 900 (arquivo `.woff` ou `.ttf` de `@fontsource/archivo`, ou equivalente; WOFF2 não é suportado pelo opentype.js).
  - O slogan "Embalagens que valorizam o seu produto." sai em contorno com Inter 500 na cor `neutral-900`.
  - O build dos SVGs pode ficar no mesmo script, que monta o símbolo mais o letreiro.
- [ ] **Step 4:** Implementar `build-brand-assets.ts`:
  - rasteriza os SVGs com `sharp` nas dimensões exigidas;
  - favicon com `png-to-ico` (16/32/48);
  - a imagem OG mostra a versão horizontal com slogan centralizada em fundo branco, com faixa verde de 8px no rodapé.
  - Rodar `pnpm --filter @facilecommerce/ui build:brand`.
- [ ] **Step 5:** Abrir os PNGs de conferência em `docs/brand/yespack/logo/png/` e o PNG original, lado a lado, e confirmar a fidelidade visual. No relatório, registrar o que foi corrigido em relação ao original.
- [ ] **Step 6:** Rodar os testes. Esperado: PASS. Commit `feat(brand): logo da Yespack em vetor, favicon, ícones e imagem de compartilhamento`.

### Task 3: Componentes base (shadcn)

**Files:**
- Create: `packages/ui/components.json` (shadcn, Tailwind 4, `cssVariables: true`, aliases para `@facilecommerce/ui/components` e `@facilecommerce/ui/lib/utils`)
- Create:
  - `packages/ui/src/lib/utils.ts` (`cn`)
  - `packages/ui/src/components/button.tsx`, `input.tsx`, `select.tsx`, `badge.tsx`, `alert.tsx`, `sonner.tsx` (toast), `skeleton.tsx`, `label.tsx`
- Test: `packages/ui/src/__tests__/components.test.tsx`

**Interfaces:**
- Consumes: `base.css` e as variáveis do tema (Task 1).
- Produces:
  - `Button`, com variantes `variant: "default" | "secondary" | "outline" | "ghost" | "link" | "destructive"` e tamanhos `size: "sm" | "default" | "lg" | "icon"`. Aceita `asChild` e, por padrão, usa `font-heading` em peso 700.
  - `Badge`, com `variant: "default" | "secondary" | "outline" | "wholesale" | "success" | "warning" | "destructive"`.
  - `Input`, `Label`, `Select*` (exports do shadcn), `Alert` (`variant: "default" | "destructive" | "success"`), `Toaster` mais `toast` (sonner) e `Skeleton`.

- [ ] **Step 1: Escrever os testes que falham** (`components.test.tsx`):
  - `Button` renderiza um `<button>` com as classes `bg-primary` e `text-primary-foreground` no padrão; aplica `disabled` e mantém `focus-visible:ring-ring`; com `asChild`, renderiza um `<a>`.
  - `Badge variant="wholesale"` tem as classes `bg-wholesale` e `text-wholesale-foreground`.
  - `Input` com `aria-invalid="true"` recebe a classe `aria-invalid:border-destructive`.
  - Varredura: nenhum arquivo em `src/components/**` contém `/#[0-9a-f]{3,8}\b/i` nem as classes de escala crua `green-`, `blue-` ou `neutral-`. Componentes só usam tokens semânticos.
- [ ] **Step 2:** Rodar `pnpm --filter @facilecommerce/ui test components`. Esperado: FAIL.
- [ ] **Step 3:** Gerar os componentes com `pnpm dlx shadcn@latest add button input select badge alert sonner skeleton label` (de dentro de `packages/ui`) e ajustar as variantes acima.
  - Adicionar `wholesale`, `success` e `warning` ao Badge e `success` ao Alert.
  - Raio a partir de `--radius`. Sem sombra nos botões. Borda de 1px em `border-border`.
- [ ] **Step 4:** Rodar os testes, `lint` e `typecheck` do pacote. Esperado: PASS. Commit `feat(ui): componentes base no padrão Yespack`.

### Task 4: Componentes de comércio e regras de quantidade e atacado

**Files:**
- Create: `packages/ui/src/lib/wholesale.ts`, `packages/ui/src/lib/money.ts`
- Create: `packages/ui/src/components/quantity-selector.tsx`, `price.tsx`, `wholesale-tier-table.tsx`, `wholesale-progress.tsx`, `product-card.tsx`
- Test: `packages/ui/src/__tests__/wholesale.test.ts`, `money.test.ts`, `commerce-components.test.tsx`

**Interfaces:**
- Consumes: `Button`, `Badge`, `Input` e `Skeleton` (Task 3).
- Produces:
  - `type WholesaleTier = { minQuantity: number; maxQuantity: number | null; unitAmount: number }`
  - `normalizeQuantity(raw: unknown, opts: { min: number; step: number }): number` retorna o menor valor que seja ≥ `min`, múltiplo de `step` e ≥ o valor digitado (arredonda para cima). Entrada inválida retorna `min`.
  - `getActiveTier(tiers: WholesaleTier[], qty: number): WholesaleTier | null`: aceita tiers em qualquer ordem.
  - `getNextTier(tiers: WholesaleTier[], qty: number): { tier: WholesaleTier; missing: number } | null`
  - `formatMoney(amount: number, currencyCode: string, locale: string): string`: o valor é decimal, como no Medusa v2 (2.5 = R$ 2,50).
  - Componentes:
    - `<QuantitySelector value min step onChange />`: botões − e + mais campo; o valor sempre normalizado.
    - `<Price amount currencyCode locale compareAtAmount? wholesaleAmount? />`
    - `<WholesaleTierTable tiers currencyCode locale activeQuantity? />`
    - `<WholesaleProgress tiers quantity unit="caixas" />`: mostra "Faltam {missing} {unit} para o preço de atacado ({preço} cada)"; quando já está na última faixa, mostra "Você já está no melhor preço de atacado".
    - `<ProductCard href title imageUrl? imageAlt subtitle? price wholesaleFromAmount? wholesaleFromQuantity? />`
  - Essas funções só exibem e normalizam na interface. A validação de verdade fica no servidor (Fase 2).

- [ ] **Step 1: Escrever os testes que falham**
  - `wholesale.test.ts`:
    - `normalizeQuantity` com `{min: 10, step: 5}`:
      - `""` → 10, `0` → 10, `-3` → 10, `"abc"` → 10, `7` → 10;
      - `12` → 15, `15` → 15, `12.4` → 15, `"20"` → 20.
    - Com `{min: 1, step: 1}`: `3` → 3.
    - Tiers `[{50,99,2.1},{1,49,2.5},{100,null,1.9}]` (fora de ordem):
      - `getActiveTier(...,49).unitAmount` = 2.5; `(...,50)` = 2.1; `(...,100)` e `(...,5000)` = 1.9;
      - `getNextTier(...,30)` = `{tier: minQuantity 50, missing: 20}`; `getNextTier(...,100)` = `null`.
    - `getActiveTier([], 10)` = `null`.
  - `money.test.ts`: `formatMoney(2.5,"brl","pt-BR")` = `"R$ 2,50"` (normalizar o espaço não separável no assert); `formatMoney(2.105,...)` = `"R$ 2,11"`; `formatMoney(0,...)` = `"R$ 0,00"`.
  - `commerce-components.test.tsx`:
    - `QuantitySelector`:
      - com `min=10 step=5 value=10`, clicar em "+" chama `onChange(15)`;
      - clicar em "−" no 10 não chama `onChange` com menos de 10 e o botão fica `disabled`;
      - digitar "12" e sair do campo chama `onChange(15)`.
    - `Price` com `wholesaleAmount` ≥ `amount` não mostra o preço de atacado. Com `compareAtAmount` maior, mostra o preço riscado (`<s>`).
    - `WholesaleProgress` com os tiers acima e `quantity=30` mostra o texto "Faltam 20 caixas para o preço de atacado (R$ 2,10 cada)".
    - `WholesaleTierTable` marca a linha ativa com `aria-current="true"`.
    - `ProductCard` sem `imageUrl` mostra o placeholder `data-testid="product-card-placeholder"`. Com título de 200 caracteres, o título tem a classe `line-clamp-2`.
- [ ] **Step 2:** Rodar os testes. Esperado: FAIL.
- [ ] **Step 3:** Implementar as funções e os componentes.
  - Preços com `tabular-nums` e `font-heading`.
  - Atacado usa os tokens `wholesale*`.
  - Placeholder do card: fundo `muted` com o ícone `Package` (lucide) e nenhum texto de marca.
  - A imagem do card tem proporção 1:1.
- [ ] **Step 4:** Rodar os testes, `lint` e `typecheck`. Esperado: PASS. Commit `feat(ui): componentes de comércio, quantidade e atacado`.

### Task 5: Loja Yespack no Tailwind 4 com o tema, as fontes, o cabeçalho e o rodapé novos

**Files:**
- Modify:
  - `apps/store-yespack/package.json`: adicionar `@facilecommerce/ui: workspace:*`, `tailwindcss@^4` e `@tailwindcss/postcss`; remover `autoprefixer`.
  - `apps/store-yespack/postcss.config.js`, `apps/store-yespack/src/styles/globals.css`
  - `apps/store-yespack/tailwind.config.js`: mantido só como config legada, carregada por `@config`, enquanto as páginas do starter existirem.
  - `apps/store-yespack/src/app/layout.tsx`: `next/font/google` Archivo (400–900) e Inter (400–700), com `variable` aplicada em `--font-heading` e `--font-body`, e o `<Toaster />`.
  - `apps/store-yespack/next.config.js`: `transpilePackages: ["@facilecommerce/ui"]`, se necessário.
  - `apps/store-yespack/src/modules/layout/templates/nav/index.tsx`, `apps/store-yespack/src/modules/layout/templates/footer/index.tsx`
- Delete: `apps/store-yespack/src/modules/layout/components/medusa-cta` (propaganda do starter), se ficar sem uso.

**Interfaces:**
- Consumes:
  - `@facilecommerce/ui/styles/base.css` e `@facilecommerce/ui/themes/yespack.css` (Task 1);
  - `Button` e `Badge` (Task 3);
  - os SVGs `yespack-horizontal.svg` e `yespack-icone.svg` (Task 2), copiados para `apps/store-yespack/public/brand/`;
  - os ícones e o OG já gerados em `src/app/` (Task 2).
- Produces: a loja renderizando com o tema Yespack, que é o ponto de partida das páginas da Fase 2.

- [ ] **Step 1:** Migrar para Tailwind 4.
  - O `globals.css` passa a ter, nesta ordem: `@import "@facilecommerce/ui/styles/base.css"`, `@import "@facilecommerce/ui/themes/yespack.css"`, `@config "../../tailwind.config.js"` (mantém o `@medusajs/ui-preset` das telas antigas) e `@source` das pastas `src/`.
  - Revisar e adaptar o conteúdo atual do `globals.css` para a sintaxe v4 (`@layer` e `@utility`).
  - Rodar `pnpm --filter @facilecommerce/store-yespack exec tailwindcss` só se precisar diagnosticar.
- [ ] **Step 2:** Rodar `pnpm --filter @facilecommerce/store-yespack typecheck && pnpm --filter @facilecommerce/store-yespack lint`. Esperado: 0 erros.
- [ ] **Step 3:** Novo cabeçalho.
  - No celular: logo (ícone mais letreiro), busca, carrinho com contador e menu lateral.
  - No desktop: logo à esquerda; links "Produtos", "Atacado" e "Personalizadas" (rotas que ainda não existem continuam como links, para a Fase 2 criar); busca e carrinho.
  - Reaproveitar a lógica atual de carrinho, busca e menu lateral; trocar só a apresentação.
  - Remover o seletor de país e idioma da navegação visível (loja só BR, pt-BR).
- [ ] **Step 4:** Novo rodapé.
  - Logo monocromático escuro mais o slogan; colunas "Loja" (Produtos, Atacado, Personalizadas), "Institucional" (Sobre, Políticas) e "Atendimento".
  - Nenhum dado de contato inventado: usar `[FICTÍCIO]` onde faltar dado real.
  - Remover os links e a marca do Medusa e do starter.
- [ ] **Step 5:** Verificar com o backend local no ar (`pnpm infra:up`, `pnpm backend:dev`; a porta 8000 local pode estar ocupada, então siga o README para usar outra):
  - `pnpm --filter @facilecommerce/store-yespack build`. Esperado: sucesso.
  - Com `next start`, abrir a home, uma listagem, um produto `[FICTÍCIO]`, o carrinho e o início do checkout, em 390px e em 1280px de largura. Esperado: todas carregam sem erro no console, com a fonte Archivo nos títulos e as cores do tema.
  - Salvar screenshots em `.superpowers/` (fora do Git) e citar no relatório.
- [ ] **Step 6:** Commit `feat(store-yespack): Tailwind 4, tema Yespack, fontes, cabeçalho e rodapé`.

### Task 6: Manual da marca

**Files:**
- Create: `docs/brand/yespack/README.md`
- Create: `packages/ui/scripts/build-manual.tsx`, `packages/ui/manual/` (seções do manual em TSX)
- Create (gerado e versionado): `docs/brand/yespack/manual.html`
- Test: `packages/ui/src/__tests__/manual.test.ts`

**Interfaces:**
- Consumes: `yespack.json` e `contrastRatio` (Task 1), os SVGs (Task 2) e todos os componentes (Tasks 3 e 4).
- Produces:
  - `docs/brand/yespack/manual.html`: autocontido, com CSS compilado por `@tailwindcss/cli` e SVGs embutidos, abrindo offline.
  - O script `build:manual` em `packages/ui`.

- [ ] **Step 1: Escrever os testes que falham** (`manual.test.ts`, depois de rodar o build):
  - O HTML contém as seções com `id` `logo`, `cores`, `contraste`, `tipografia`, `espacamento`, `componentes`, `atacado`, `fotos`, `tom-de-voz` e `exemplo`.
  - Toda cor de `colors.semantic` aparece como texto hex no HTML.
  - Não há `<link` nem `<script src=` apontando para fora (autocontido).
  - A tabela de contraste mostra a razão de cada `contrastPairs`, com 2 casas decimais.
- [ ] **Step 2:** Rodar `pnpm --filter @facilecommerce/ui test manual`. Esperado: FAIL.
- [ ] **Step 3:** Escrever `docs/brand/yespack/README.md` (pt-BR). Ele cobre:
  - o posicionamento e o slogan, copiados do spec;
  - os usos do logo: versões, área de proteção (= altura do "Y"), tamanho mínimo (ícone 24px; horizontal 120px de largura) e usos proibidos (distorcer, trocar cores, girar, aplicar sobre foto sem contraste);
  - a paleta e o papel de cada cor, a tipografia, o espaçamento e os ícones;
  - as regras de foto: fundo claro neutro, 1:1 na listagem, caixa montada mais detalhe do visor e do material, rótulo `[FICTÍCIO]` nos exemplos;
  - o tom de voz: direto, próximo e confiável, com exemplos de botão, erro, estado vazio e atacado, e as proibições do spec.
- [ ] **Step 4:** Implementar `build-manual.tsx`.
  - Renderiza as seções com `renderToStaticMarkup` usando os componentes reais, em todos os estados: hover e foco demonstrados por classes estáticas equivalentes, além de desabilitado e erro.
  - A seção `exemplo` traz uma listagem com 4 `ProductCard` e uma página de produto (galeria placeholder, `Price`, `QuantitySelector` estático, `WholesaleTierTable`, `WholesaleProgress` e `Button`), tudo com produtos `[FICTÍCIO]`.
  - Compila o CSS com `@tailwindcss/cli` sobre as próprias seções e embute tudo num único HTML.
- [ ] **Step 5:** Rodar `pnpm --filter @facilecommerce/ui build:manual && pnpm --filter @facilecommerce/ui test`. Esperado: PASS. Abrir `docs/brand/yespack/manual.html` no navegador e conferir.
- [ ] **Step 6:** Commit `docs(brand): manual da marca Yespack`.

**Depois das tasks (controller, não subagente):** publicar `docs/brand/yespack/manual.html` como página privada (artifact), lendo antes o `guide` do servidor de artifacts, e entregar o link ao responsável. Página privada não é publicação externa, mas não compartilhar sem pedido.
