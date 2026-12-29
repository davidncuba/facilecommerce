# Identidade visual MakeCub: plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Entregar logo, tema, componentes e manual da MakeCub em `packages/ui`, deixando o pacote pronto para várias marcas sem mudar a Yespack.

**Architecture:** O que é igual entre marcas (tema, exportação de imagens, tabelas do manual, componentes) fica compartilhado. O que é próprio (desenho do logo, textos e exemplos do manual) fica numa pasta por marca. Os componentes escolhem os textos pelo `locale`, que é serializável entre servidor e cliente no Next.

**Tech Stack:** o que `packages/ui` já usa (Tailwind 4, Radix, zod, opentype.js, sharp, Vitest), mais `@fontsource-variable/outfit` e `@fontsource-variable/figtree` como devDependencies.

**Spec:** `docs/superpowers/specs/2026-12-29-identidade-visual-makecub-design.md`

## Global Constraints

- Yespack: `src/themes/yespack.css`, os logos e o `<body>` do manual ficam idênticos byte a byte. O CSS embutido no manual só pode ganhar classes dos componentes novos. As chamadas atuais em `apps/store-yespack` não mudam.
- Cores exatas da MakeCub: `#252B45`, `#B8CBFF`, `#FF9B80`, `#F7F8FC`. Texto branco sobre coral é proibido.
- Títulos em Outfit, textos em Figtree. Raio base 10px. Só tema claro.
- Contraste: texto 4,5:1; texto grande e gráficos necessários 3:1.
- MakeCub em en-GB e GBP, sem nenhum texto em português na interface ou no manual. Exemplos marcados `[SAMPLE]`.
- Sem mascote, material de gráfica, loja nova ou publicação externa.
- Não tocar em `apps/backend`. Outra sessão pode commitar na mesma branch: usar sempre `git add <caminhos>` e `git commit -- <caminhos>`.
- Regras do `AGENTS.md`: sem ponto e vírgula, aspas duplas, sem emoji, nunca ler `.env`, lockfile só pelo pnpm.
- Commits terminam com `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`.

## Review Focus

1. **"1,000" digitado em en-GB** deve valer mil, e "1.000" continua mil em pt-BR (Task 2).
2. **Cor clara no seletor** (branco sobre painel branco): a amostra precisa de borda visível, e a escolha não pode depender só da cor (Task 3).
3. **Opção esgotada**: não pode ser escolhida por clique nem por teclado (Task 3).
4. **Ícone em 16px**: o vão entre tampa e M não pode sumir (Task 4).
5. **Português vazando na MakeCub**, inclusive em rótulos para leitor de tela (Tasks 2 e 5).

---

### Task 1: Escalas por marca e tema MakeCub

**Files:**
- Modify: `packages/ui/tokens/schema.ts`, `packages/ui/scripts/build-themes.ts`
- Create: `packages/ui/tokens/makecub.json`; gerado: `packages/ui/src/themes/makecub.css`
- Test: `packages/ui/src/__tests__/tokens.test.ts`, `packages/ui/src/__tests__/contrast.test.ts`

**Interfaces:**
- Produces: `StoreTokens["colors"]["scales"]` passa a ser `{ neutral: Scale } & Record<string, Scale>`, com nomes `/^[a-z]+$/`. `BASE_SCALES = ["green", "blue", "neutral"] as const`, exportado de `build-themes.ts`: as escalas que `base.css` já mapeia.

- [ ] **Step 1: Testes que falham.** Rodar os testes atuais de schema, sincronia e contraste para as duas marcas com `describe.each`. O teste do verde continua só na Yespack. Acrescentar:

```ts
it("a MakeCub tem as quatro cores exatas nas escalas", () => {
  const { lilac, coral, neutral } = makecub.colors.scales
  expect(Object.values(neutral)).toEqual(expect.arrayContaining(["#252B45", "#F7F8FC"]))
  expect(Object.values(lilac)).toContain("#B8CBFF")
  expect(Object.values(coral)).toContain("#FF9B80")
})
it("escala fora da base vira utilitário no tema", () => {
  expect(read("../themes/makecub.css")).toContain("--color-coral-500: var(--coral-500);")
  expect(read("../themes/yespack.css")).not.toContain("@theme")
})
it("o botão principal da MakeCub é coral com texto azul-marinho", () => {
  expect(makecub.colors.semantic.primary).toBe("#FF9B80")
  expect(makecub.colors.semantic["primary-foreground"]).toBe("#252B45")
})
```

- [ ] **Step 2:** `pnpm --filter @facilecommerce/ui test tokens contrast`. Esperado: FAIL.
- [ ] **Step 3: Implementar.** `renderTheme` acrescenta, depois de `:root`, um bloco `@theme inline` só com as escalas fora de `BASE_SCALES`. Valores de `makecub.json`:
  - escalas `lilac`, `coral` e `neutral`, de 50 a 950;
  - `background` `#F7F8FC`; `card` e `popover` `#FFFFFF`; `foreground` `#252B45`;
  - `secondary`, `accent` e `wholesale-muted`: o passo claro de lilás próximo de `#E6EDFF`;
  - `ring`: o passo escuro de lilás com 4,5:1 sobre `background`, `card` e `accent`;
  - `destructive`: vermelho escuro com 4,5:1 sobre `background`;
  - fontes `Outfit` e `Figtree`, raio 10;
  - `contrastPairs`: os da Yespack, menos `primary/background`, mais `ring/card`, `ring/accent`, `muted-foreground/card` e `destructive/card` como `text`, e `input/card` como `graphic`.
- [ ] **Step 4:** `grep -rn "text-primary\b" packages/ui/src/components`. Qualquer uso como texto sobre fundo claro reprova na MakeCub: trocar por um token que passe, sem mudar a cor na Yespack.
- [ ] **Step 5:** `pnpm --filter @facilecommerce/ui build:themes && pnpm --filter @facilecommerce/ui test && git diff --exit-code packages/ui/src/themes/yespack.css`. Esperado: PASS e nenhum diff.
- [ ] **Step 6:** Commit `feat(ui): escalas de cor por marca e tema MakeCub`.

### Task 2: Textos e números por idioma

**Files:**
- Create: `packages/ui/src/lib/labels.ts`
- Modify: `packages/ui/src/lib/wholesale.ts` e, em `packages/ui/src/components/`: `price.tsx`, `product-card.tsx`, `quantity-selector.tsx`, `wholesale-progress.tsx`, `wholesale-tier-table.tsx`
- Test: `packages/ui/src/__tests__/labels.test.tsx`, `packages/ui/src/__tests__/wholesale.test.ts`

**Interfaces:**
- Produces:
  - `labelsFor(locale: string): UiLabels`: inglês quando o locale começa com `en`; nos demais casos, os textos pt-BR atuais.
  - `parseQuantity(raw: unknown, locale = "pt-BR"): number` e `normalizeQuantity(raw, { min, step, locale? })`.
  - `QuantitySelector` ganha `locale?: string` (padrão `"pt-BR"`). Em `WholesaleProgress`, `unit` e `unitSingular` sem valor vêm de `labelsFor`.

Textos em inglês:

| Hoje | en-GB |
| --- | --- |
| Preço anterior: | Previous price: |
| Atacado: | Bulk price: |
| Atacado a partir de N caixa(s): | Bulk price from N item(s): |
| Esgotado | Sold out |
| Diminuir / Aumentar quantidade | Decrease / Increase quantity |
| Quantidade | Quantity |
| Falta(m) N … para o preço de atacado (X cada) | Add N more item(s) for the bulk price (X each) |
| Você já está no melhor preço de atacado | You already have the best bulk price |
| Preços de atacado por quantidade | Bulk prices by quantity |
| Preço por caixa | Price each |
| N ou mais / N a M | N or more / N to M |

- [ ] **Step 1: Testes que falham.** Em `labels.test.tsx`, renderizar os cinco componentes com `locale="en-GB"` e `currencyCode="gbp"`, conferir cada texto da tabela (singular e plural) e que o HTML não casa `/Atacado|Esgotado|Quantidade|caixa|Preço|quantidade/`. Em `wholesale.test.ts`:

```ts
expect(parseQuantity("1,000", "en-GB")).toBe(1000)
expect(parseQuantity("2.5", "en-GB")).toBe(2.5)
expect(parseQuantity("1.000")).toBe(1000)
expect(normalizeQuantity("1,000", { min: 1, step: 1, locale: "en-GB" })).toBe(1000)
```

- [ ] **Step 2:** `pnpm --filter @facilecommerce/ui test labels wholesale`. Esperado: FAIL.
- [ ] **Step 3:** Implementar. Os testes existentes em português não são editados.
- [ ] **Step 4:** `pnpm --filter @facilecommerce/ui test && pnpm --filter @facilecommerce/ui typecheck`. Esperado: PASS.
- [ ] **Step 5:** Commit `feat(ui): textos e quantidades por idioma`.

### Task 3: Seletor de cor, grupo de opções e linha de medida

**Files:**
- Create: em `packages/ui/src/components/`: `swatch-picker.tsx`, `option-group.tsx`, `dimension-line.tsx`
- Test: `packages/ui/src/__tests__/configurator-components.test.tsx`

**Interfaces:**
- Produces:
  - `SwatchPicker({ label, options: { value: string; label: string; hex: string; disabled?: boolean }[], value, onValueChange, className? })`
  - `OptionGroup({ label, options: { value: string; label: string; disabled?: boolean }[], value, onValueChange, className? })`
  - `DimensionLine({ valueMm: number, label: string, locale?: string, className? })`, com `locale` padrão `"pt-BR"`.

- [ ] **Step 1: Testes que falham:**
  - os dois seletores expõem `radiogroup` com o nome de `label` e um `radio` por opção com o nome da opção;
  - clique e seta do teclado chamam `onValueChange` com o valor certo;
  - opção `disabled` não é escolhida por clique, e a seta a pula;
  - só o nome da cor selecionada aparece como texto visível, ao lado do rótulo (`Colour: Navy`), e muda com a seleção;
  - toda amostra tem a classe `border-input`;
  - `DimensionLine` com `valueMm={78}`, `label="Width"` e `locale="en-GB"` mostra `78 mm` e tem nome acessível `Width: 78 mm`.
- [ ] **Step 2:** `pnpm --filter @facilecommerce/ui test configurator`. Esperado: FAIL.
- [ ] **Step 3:** Implementar com `RadioGroup` de `radix-ui`. Seleção: anel `foreground` afastado da amostra em `SwatchPicker`; fundo `foreground` com texto `background` em `OptionGroup`. Alvo de toque de pelo menos 40px. A linha de medida é decorativa (`aria-hidden`), com o valor em texto.
- [ ] **Step 4:** `pnpm --filter @facilecommerce/ui test`. Esperado: PASS, inclusive a varredura de marca.
- [ ] **Step 5:** Commit `feat(ui): seletor de cor, opções e linha de medida`.

### Task 4: Logo MakeCub em vetor

**Files:**
- Create: `packages/ui/scripts/brands/yespack.ts` (geometria e layout movidos sem alteração), `packages/ui/scripts/brands/makecub.ts`, `packages/ui/scripts/brand-export.ts`
- Modify: `packages/ui/scripts/build-brand-assets.ts` (só percorre as marcas), `packages/ui/package.json`
- Create (gerados): `docs/brand/makecub/logo/makecub-{horizontal,horizontal-slogan,horizontal-reversed,icon,icon-reversed,mono-dark,mono-white}.svg`, `logo/png/*.png`, `docs/brand/makecub/app/{icon.svg,favicon.ico,apple-icon.png,icon-512.png,opengraph-image.png}`
- Test: `packages/ui/src/__tests__/brand-assets.test.ts`

**Interfaces:**
- Produces, em `brand-export.ts`:

```ts
export type Brand = {
  name: string
  logoDir: URL
  buildLogos(): Promise<Record<string, string>>
  icon: string // SVG quadrado do favicon
  appIcon: { svg: string; background: string } // ícones de 180 e 512px
  social: string // nome do SVG usado na imagem de compartilhamento
  onDark: string[] // SVGs claros; a prévia sai sobre darkColor
  darkColor: string
  accentColor: string // faixa da imagem de compartilhamento
  app: { iconSvg: URL; favicon: URL; appleIcon: URL; icon512: URL; openGraph: URL }
}
export function exportBrand(brand: Brand): Promise<void>
```

- [ ] **Step 1:** `pnpm --filter @facilecommerce/ui build:brand && git diff --exit-code docs/brand/yespack apps/store-yespack`. Registrar se o gerador atual já reproduz os arquivos. Se só os PNG ou ICO mudarem por versão da biblioteca, restaurá-los com `git restore` e exigir igualdade apenas dos SVG.
- [ ] **Step 2: Testes que falham.** Repetir para a MakeCub os testes de contorno, cores dos tokens, versão branca, ícone quadrado e tamanhos das imagens. Conferir também que o pixel do canto de `icon-512.png` é `#252B45`, e acrescentar:

```ts
it("o vão entre a tampa e o M continua visível em 16px", async () => {
  const { data, info } = await sharp(Buffer.from(readMakecub("makecub-icon.svg")), { density: 300 })
    .resize(16, 16).raw().toBuffer({ resolveWithObject: true })
  const column = Array.from({ length: 16 }, (_, y) => data[(y * 16 + 8) * info.channels + 3])
  const solid = column.map((alpha) => alpha > 200)
  const firstSolid = solid.indexOf(true)
  const lastSolid = solid.lastIndexOf(true)
  expect(Math.min(...column.slice(firstSolid, lastSolid + 1))).toBeLessThan(160)
})
```

- [ ] **Step 3:** `pnpm --filter @facilecommerce/ui test brand-assets`. Esperado: FAIL.
- [ ] **Step 4: Implementar.** Instalar as fontes com `pnpm --filter @facilecommerce/ui add -D @fontsource-variable/outfit @fontsource-variable/figtree`. Partir da geometria do spec, com cantos em contorno real e sem `stroke`. Letreiro em Outfit 700, slogan em Figtree 500 e ponto em hexágono coral. As versões monocromáticas usam uma cor só. As invertidas usam M e letreiro `#FFFFFF`, tampa e ponto `#B8CBFF`, em fundo transparente. `appIcon` da MakeCub: `makecub-icon-reversed.svg` sobre `#252B45`; da Yespack: o ícone atual sobre branco. Se o vão falhar em 16px, aumentá-lo no ícone.
- [ ] **Step 5:** `pnpm --filter @facilecommerce/ui build:brand && pnpm --filter @facilecommerce/ui test && git diff --exit-code -- 'docs/brand/yespack/logo/*.svg'`. Esperado: PASS. Abrir os PNGs ao lado de `estudos/logo-direcoes.png` e conferir a semelhança.
- [ ] **Step 6:** Commit `feat(marca): logo MakeCub em vetor e exportações`.

### Task 5: Manual por marca

**Files:**
- Move: seções atuais de `packages/ui/manual/` para `packages/ui/manual/yespack/`
- Create: `packages/ui/manual/shared/` (`layout.tsx` com `Section`, `Block`, `State`, `Row`, `Table`, `Rules` e `FOCUS`; `colour-tables.tsx` com escalas, tokens e contraste), `packages/ui/manual/makecub/`, `docs/brand/makecub/README.md`
- Modify: `packages/ui/scripts/build-manual.tsx`
- Create (gerado): `docs/brand/makecub/manual.html`
- Test: `packages/ui/src/__tests__/manual.test.ts`

**Interfaces:**
- Consumes: `labelsFor` (via `locale`), os três componentes da Task 3 e os SVGs da Task 4.
- Produces: `renderBody(brand: "yespack" | "makecub"): string`. Cada pasta de marca exporta `Manual` e tem seu `manual.css`, que importa a base e o próprio tema e declara `@source "../shared"`. O CLI do Tailwind roda com `cwd` na pasta da marca, para as classes de uma não entrarem na outra.

- [ ] **Step 1: Testes que falham.** Rodar os testes atuais do manual para as duas marcas, com seções, fontes e separador decimal próprios (`13,10:1` e `13.10:1`). Seções da MakeCub: `logo`, `colours`, `contrast`, `typography`, `spacing`, `icons`, `components`, `bulk-pricing`, `photography`, `tone-of-voice`, `example`. Acrescentar:

```ts
it("o manual da MakeCub está em inglês britânico", () => {
  expect(makecubHtml).toContain('<html lang="en-GB">')
  expect(renderBody("makecub")).not.toMatch(/[ãõç]|Atacado|FICTÍCIO|Yespack|R\$/i)
  expect(renderBody("makecub")).toContain("[SAMPLE]")
})
```

- [ ] **Step 2:** `pnpm --filter @facilecommerce/ui test manual`. Esperado: FAIL.
- [ ] **Step 3:** Separar o compartilhado sem mudar o HTML da Yespack. O teste de sincronia com o `manual.html` já versionado prova isso antes de qualquer novo build.
- [ ] **Step 4:** Escrever as seções e o README da MakeCub:
  - logo: versões, a invertida só sobre azul-marinho, área de proteção (altura do hexágono do ponto vezes 4), ícone com no mínimo 16px, horizontal com no mínimo 100px, usos proibidos;
  - regra do coral: só ação principal e detalhe do logo, sempre com texto azul-marinho;
  - preço por quantidade: tabela com valores `[SAMPLE]` e a regra "Bulk prices apply to identical items. Different names or designs are counted separately.", com o exemplo de 25 chaveiros com 25 nomes, que pagam o preço unitário;
  - fotos: peça real, fundo claro neutro, 1:1 na listagem, detalhe da textura e referência de tamanho;
  - tom de voz: amigável, direto e confiante, com exemplos de botão ("Start designing"), erro ("That name is too long for this keyring. Try 10 characters or fewer."), vazio ("Your basket is empty. Start with a name keyring.") e preço por quantidade;
  - proibições: urgência falsa, avaliação inventada, linguagem técnica de impressão 3D na venda, e "Made to order in Great Britain" quando não for verdade;
  - exemplo: a tela do estilo 1 (título "Make it yours.", prévia do chaveiro com `DimensionLine`, painel com `SwatchPicker`, `OptionGroup`, preço de £6.99 e "Add to basket"), mais uma listagem.
- [ ] **Step 5:** `pnpm --filter @facilecommerce/ui build:manual && pnpm --filter @facilecommerce/ui test`. Esperado: PASS. Em `git diff docs/brand/yespack/manual.html`, só a linha do CSS pode mudar.
- [ ] **Step 6:** Capturar os dois manuais em 390px e 1440px e conferir a MakeCub contra `estudos/estilos-loja.png`: sem corte, sobreposição ou rolagem lateral da página.
- [ ] **Step 7:** Commit `docs(marca): manual da MakeCub`.

### Task 6: Documentação e verificação final

**Files:**
- Modify: `docs/architecture.md` (como adicionar uma marca em `packages/ui`), `docs/superpowers/plans/2026-12-28-roadmap-ate-producao.md` (Fase 7: marca MakeCub entregue), `docs/brand/yespack/README.md` só se um comando tiver mudado

- [ ] **Step 1:** Atualizar os documentos, com a lista exata do que criar para uma marca nova: `tokens/<marca>.json`, `scripts/brands/<marca>.ts`, `manual/<marca>/` e `docs/brand/<marca>/`.
- [ ] **Step 2:** Na raiz: `pnpm --filter @facilecommerce/ui lint && pnpm --filter @facilecommerce/ui typecheck && pnpm --filter @facilecommerce/ui test`, e lint e typecheck de `apps/store-yespack`. Esperado: 0 erros.
- [ ] **Step 3:** `next build` da loja Yespack com a API no ar. Se a API não estiver disponível, registrar que não foi verificado e deixar para o CI.
- [ ] **Step 4:** Commit `docs: como adicionar uma marca`.
