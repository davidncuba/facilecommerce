# facilecommerce — Roadmap até produção

**Spec:** `docs/superpowers/specs/2026-12-28-plataforma-ecommerce-design.md` (amplia `YESPACK_PROJETO.md`)
**Data:** 28/12/2026

Este roadmap cobre todas as fases até a Yespack no ar e a loja UK. **Cada fase recebe seu próprio plano detalhado** (`docs/superpowers/plans/AAAA-MM-DD-fase-N-*.md`) quando a fase anterior termina, pois depende do código real produzido. O plano detalhado da Fase 1 já existe: `2026-12-28-fase-1-base.md`.

Legenda: 🛑 = ponto que exige aprovação/insumo do responsável antes de seguir.

---

## Fase 1 — Base da plataforma (local)

**Entrega:** monorepo `facilecommerce` a partir do `medusajs/dtc-starter` (commit `2d111f3`, Medusa 2.25.5, Next 16.5.1); Postgres + Redis locais via Docker; configuração por variáveis e por "perfil de loja" (`stores/<slug>/profile.json`); seed Brasil/BRL parametrizado; loja `store-yespack` rodando com produtos fictícios; TypeScript strict; CI no GitHub Actions.
**Aceite:** desenvolvedor novo sobe backend, admin e loja Yespack seguindo só o README; CI verde.
**Depende de:** nada.
**🛑 Do responsável:** criar o repositório vazio `facilecommerce` no GitHub (ou autorizar a criação) para o push e o CI.

## Fase 2 — Catálogo e UX Yespack

**Entrega:**
- `packages/ui` com shadcn/ui (Tailwind na versão suportada pelo shadcn atual) e tema da Yespack; `apps/store-yespack` em pt-BR.
- Rotas do `YESPACK_PROJETO.md` §5 (home, produtos, categoria, produto, carrinho, atacado, personalizadas [formulário simples], sobre, políticas).
- Campos de produto do `YESPACK_PROJETO.md` §4 (material, gramatura, cor, visor, medidas montada/expedição, peso, `min_order_qty`/`step_qty`, prazo de produção) via módulo/links ou metadata validada.
- **Tela "Atacado"** no admin: faixas padrão da loja (% sobre o preço base) + sobrescrita por variante; workflow grava preços nativos `min_quantity`/`max_quantity`. Flag para desligar por loja.
- Exibição de faixas no produto/carrinho ("faltam N para o atacado"); validação de mínimo/múltiplo no backend.
- Busca e filtros (categoria, medida, material, cor, visor); SEO (metadata, canonical, sitemap, robots, JSON-LD Product/Offer); imagens otimizadas.
**Feito:** identidade visual e design system (`packages/ui`, logo em vetor, manual em `docs/brand/yespack/`, loja no Tailwind 4 com tema, fontes, cabeçalho e rodapé). Ver `docs/superpowers/plans/2026-12-28-identidade-visual.md`.
**Herdado da identidade visual (resolver nas páginas da Fase 2):**
- ~~`ProductCard`: trocar `<a>`/`<img>` por Next `Link`/`Image` (prop `linkComponent` ou `asChild`) e mostrar o placeholder quando a imagem falhar (`onError`).~~ Resolvido na parte 2.
- ~~`WholesaleProgress`: não renderizar nada quando todas as faixas têm o mesmo preço. Hoje diz "melhor preço de atacado" sem desconto real.~~ Resolvido na parte 2.
- ~~`QuantitySelector` com carrinho assíncrono: estado pendente ou desabilitado para não voltar ao valor antigo nem repetir cliques.~~ Resolvido na parte 2.
- `Button`: o estado `aria-invalid` não aparece nas variantes primary e destructive.
- Link (`text-ring`) só sobre fundos brancos ou `muted`. Sobre `secondary`/`accent` o contraste é ~4,25:1: criar token de link mais escuro se precisar.
- ~~Sonner: `{...props}` sobrescreve `style`/`className` do tema. Fazer o merge.~~ Resolvido na parte 2.
- Remover as telas e os componentes do starter (country-select, language-select, `@medusajs/ui-preset` e o `@config` legado) conforme as páginas forem refeitas, e os 38 avisos de lint do starter. Parte 2: saíram os seletores de país e idioma do cabeçalho, a busca e o que sobrou sem uso; ficam o `@medusajs/ui-preset`, o `@config` e 17 avisos, nas telas de checkout, pedido e conta (Fase 3). Resolvido na parte 3a.
- ~~Painel do carrinho: o deslocamento `top-[calc(100%+13px)]` é fixo e depende da altura do cabeçalho.~~ Resolvido na parte 2 (o cabeçalho novo não tem painel).
- `build:brand`: tirar a limpeza única dos arquivos do starter (`rmSync`).
- `pnpm backend:dev` (turbo) não repassa variáveis do shell (ex.: `STORE_CORS`) para subir a loja em outra porta. Documentar no README.
**Feito:** parte 1, dados de produto e admin (módulos `product-specs` e `wholesale`, validação no carrinho, atacado contra promoções, telas do admin, seed demo, contrato `docs/contratos/produto-especificacoes.md`). Ver `docs/superpowers/plans/2026-12-28-fase-2a-produtos-admin.md`.
**Herdado da parte 1 (Fase 2a):**
- ~~**Decidido (2026-12-28): fazer na parte 3 (busca e filtros).** Quando cor ou visor são opção da variante, conferir os valores contra as listas de Atributos (spec da 2a, linha 53): validação no backend + seletor no admin. Até lá, digitar os valores iguais aos da página Atributos.~~ Resolvido na parte 3.
- Loja (parte 2):
  - ~~Mostrar "cupom não se aplica a itens em atacado" quando um código enviado some de `cart.promotions`. O cupom não volta sozinho se a quantidade cair abaixo da faixa.~~ Resolvido na parte 2.
  - ~~O selo de atacado vem de `metadata.wholesale_tier_min_quantity` da linha.~~ Resolvido na parte 2.
- Admin:
  - Confirmar antes de salvar a lista de faixas vazia (apaga todos os preços de atacado).
  - Mostrar erro quando a consulta de faixas ou sobrescritas falha (hoje fica em branco).
  - "Aplicar a todas" compara texto, não número ("2,5" vs "2,50" mantém o botão desligado).
  - Máximo das medidas aparece como "9999.99": formatar em pt-BR.
  - Testes unitários de `parseIssues`; linhas repetidas no teste de `parseNumber`.
- Backend:
  - O recálculo na subida loga erro falso no `db:migrate:scripts` (workflow ainda não carregado): pular em silêncio quando o id não existe.
  - Antes da importação em massa da Fase 4:
    - a subida espera um recálculo completo, e servidor e worker disputam as travas;
    - a trava (TTL 120 s) não é renovada, e o catálogo não é paginado;
    - salvar uma variante carrega todas as sobrescritas.
  - `loadCurrentStoreProfile` lê o arquivo do disco a cada chamada: guardar em cache por processo.
  - `save-tiers` grava as faixas antes de pegar as travas das variantes.
  - A compensação de preços compara o price set inteiro.
  - A regra de órfã está repetida em 3 lugares.
  - `discount_percent` está como `real`.
  - Preços de região com regras podem vencer o preço de faixa: documentar antes de criar preço por região.
  - Mensagem estranha para quantidade decimal sem especificação ("múltiplos de 1 caixas").
  - Testes que faltam:
    - rollback de apply-to-all;
    - rota de atacado da loja sem publishable key;
    - remover linha e trocar região com atacado;
    - rollback de outros campos além da gramatura.
- Fase 4:
  - `GET /admin/attribute-values` tem limite 100: paginar ao comparar slugs.
  - Erro de validação cru (ZodError) para quem chama o workflow direto.
  - SKU novo em produto existente (variante nova?) ainda está em aberto no contrato.
  - O relatório de simulação (spec da plataforma :183) ainda diz "criado/alterado".
- Pagamento (Fase 3): recusar a quantidade na conclusão depois de um pagamento capturado gera estorno.
**Feito:** parte 2, páginas da loja (rotas em português com região fixa no Brasil, home, catálogo, categoria, produto com faixas e estoque, carrinho com atacado e cupom, atacado, Personalizadas com o módulo `custom-quote` e a página no admin, sobre e políticas `[FICTÍCIO]`, redirects do starter e limpeza do starter). Ver `docs/superpowers/plans/2026-12-29-fase-2b-paginas-loja.md`.
**Herdado da parte 2 (Fase 2b):**
- Para decidir com o responsável:
  - Cupom aplicado some sem aviso quando a quantidade entra no atacado (hoje só avisa no momento de aplicar).
  - O selo do carrinho no cabeçalho conta caixas (quase sempre "99+" para quem compra 50 a 500): contar linhas?
- Loja (parte 3 ou antes do lançamento):
  - A estimativa da página do produto ignora o que já está no carrinho (a faixa cobrada pode ser maior que a mostrada).
  - Total do carrinho usa `discount_total` (inclui desconto de frete): trocar por `item_discount_total`.
  - Honeypot `website` do formulário Personalizadas pode ser preenchido por autofill: trocar o nome (loja e backend).
  - Testes: tabela das regras do formulário contra o zod do backend, `parsePage`, `withStoreCountry`, textos institucionais (intro e descrições).
  - `validateQuote` fora do `try` em `submitQuote`; escolha do produto do exemplo de economia repetida em `load-home.ts`.
  - Galeria: placeholder duplicado do `packages/ui` e índice depois de foto que falhou; seletor de variantes só testado em unidade (sem produto com várias variantes no seed).
  - Após um ajuste automático recusado, o seletor mostra o valor ajustado enquanto o carrinho tem o antigo.
  - Heurística de `cartErrorMessage` (`\b` não é Unicode; erro de configuração de estoque vira "sem estoque" e só `warn`).
  - ~~JSON-LD do produto saiu com o starter (`product-structured-data`, no histórico em `45728da`): refazer no SEO.~~ Resolvido na parte 3.
- Checkout (Fase 3): ~~resolvidos na parte 3a.~~
  - ~~`/carrinho` ignora `?error=payment_failed|order_failed` do retorno do pagamento: mostrar a mensagem (grave depois de pagamento autorizado).~~
  - ~~"Voltar ao carrinho" do checkout aponta para `/cart` (redirect).~~
  - ~~`/br/checkout` abre direto pela URL com linha acima do estoque (o servidor recusa na conclusão).~~
- Deploy (Fase 5):
  - ~~O proxy precisa sobrescrever `x-forwarded-for` (o limite de envios das Personalizadas usa o primeiro IP).~~ Resolvido na parte 5a.
  - ~~`next/image` `remotePatterns` só aceita localhost e `*.s3.*.amazonaws.com`: incluir o host real das fotos.~~ Resolvido na parte 3 (`NEXT_PUBLIC_IMAGE_HOSTS`, ver abaixo).
  - Erro de local de estoque mal configurado aparece como "sem estoque": conferir na configuração (aceite da 5a, [`homologacao.md`](../../operacao/homologacao.md)).

**Feito:** parte 3, busca, filtros, SEO e Cor/Visor (busca em português com tolerância a erro no Postgres, filtros com contagem e ordenação em `/produtos` e `/categoria/[slug]`, canonical, sitemap, robots e JSON-LD, imagens otimizadas, opções Cor/Visor presas às listas de Atributos com widget no admin). Ver `docs/superpowers/plans/2026-12-29-fase-2c-busca-filtros-seo.md`.
**Herdado da parte 3 (Fase 2c):**
- Admin:
  - A importação CSV de produtos ficou fora da conferência de Cor/Visor: a atualização de produtos existentes não é conferida (a criação passa pelo hook, sem teste próprio).
  - Rotas sem hook de workflow, conferidas por middleware (rever ao atualizar o Medusa): `POST /admin/product-options/:id/values/:value_id`, `/admin/products/:id/options/batch`, `/admin/products/:id` e `/admin/products/batch`.
- Deploy (Fase 5):
  - ~~Num banco que já existe, reindexar o `product` depois do `db:migrate` (senão, até 1h de busca em inglês).~~ Resolvido na parte 5a (passo em [`homologacao.md`](../../operacao/homologacao.md)).
  - ~~Definir `NEXT_PUBLIC_IMAGE_HOSTS` antes de servir imagens do S3/CloudFront: foto de host fora da lista falha.~~ Resolvido na parte 5a (o valor está em `homologacao.md`; é cadastrado na Vercel na criação real).
  - ~~A URL do backend em produção nunca pode ser local (liga `dangerouslyAllowLocalIP` no otimizador de imagens).~~ Resolvido na parte 5a (`https://api.yespack.com.br`, cadastrada na Vercel na criação real).

**Antes da loja UK (Fase 7):**
- Feito na identidade MakeCub: escalas com nome por marca, textos por `locale`, testes de tokens e contraste para as duas marcas.
- Erro para `name` duplicado no gerador de temas.
- Escala tipográfica e papéis de cor nos tokens (hoje escritos à mão no manual e no README).
- Tema importado fora de `layer(...)`: documentar no `docs/brand/yespack/README.md`. Opcional: `:where(:root)` no tema gerado.
- Plugin `react-hooks` no ESLint do `packages/ui` (dependência faltando no `useEffect` do `QuantitySelector`).
- Testes de marca: cores que não sejam hex, `<path>` sem `fill`, teste de drift dos SVGs e ICO com 16/32/48.
- `manifest.ts`: `theme_color` fixo (`#0D843B`). Ler dos tokens.

**Aceite:** `YESPACK_PROJETO.md` Fase 2 — no celular, encontrar produto, escolher quantidade, ver preço correto por faixa e adicionar ao carrinho sem violar regras; preço adulterado no browser é ignorado pelo servidor.
**🛑 Do responsável:** logotipo, cores, tipografia e fotos (pode seguir com placeholders identificados como fictícios até chegarem).

## Fase 3 — Checkout, pagamento, frete e e-mail (sandbox)

**Entrega:**
- Módulo `mercadopago` (payment provider, Checkout Pro, PIX + cartão), webhooks com assinatura verificada + consulta à API, idempotência, todos os estados (aprovado, pendente, expirado, rejeitado, reembolsado, repetido, fora de ordem).
- Módulo `melhor-envio` (fulfillment provider): cotação por CEP e volumes, cache curto, erro recuperável sem preço inventado. A compra de etiqueta e o rastreio passaram ao FacilWork (decisão do responsável, 2026-12-30; Fase 4).
- Checkout visitante com CPF/CNPJ e endereço brasileiro (CEP).
- E-mails transacionais via **Amazon SES** (provider de notificação): confirmação, pagamento, envio/rastreio.
- Webhooks de sandbox chegando ao backend local via **Cloudflare Tunnel**.

**Partes (decisão do responsável, 2026-12-29):** 3a checkout de visitante e telas, sem serviço externo; 3b Mercado Pago; 3c Melhor Envio; 3d e-mails no SES.

**3e — Checkout Transparente do Mercado Pago (decisão do responsável, 2026-12-30):** pagamento com cartão e PIX dentro da loja (Bricks), no lugar do redirecionamento do Checkout Pro da 3b. Reaproveita o provider, o webhook, o estorno e as marcas da 3b. ~~Vem depois da 3c e antes do lançamento.~~ **Adiada para depois do lançamento (decisão do responsável, 2026-12-31):** a loja lança com o Checkout Pro da 3b, que já funciona e é conhecido do comprador. A 3e volta se os números mostrarem desistência na página do Mercado Pago ou se a marca no caminho todo passar a pesar. No lugar dela, antes da 3d, faz-se o aceite completo da 3b no sandbox.

**Ordem (decisão do responsável, 2026-12-29):** a Fase 5 (homologação na AWS e na Vercel) vem logo depois da 3b, antes da 3c e da 3d. Na 3b, o webhook do Mercado Pago chega por um túnel temporário (`cloudflared`, só durante os testes). Spec da 3b: [`2026-12-29-fase-3b-mercadopago-design.md`](../specs/2026-12-29-fase-3b-mercadopago-design.md).

**Feito:** parte 3a (checkout de visitante em `/checkout` com CPF ou CNPJ, endereço com CEP, entrega e pagamento de teste, pedido confirmado, contrato `docs/contratos/pedido-comprador.md`, telas do starter removidas). Ver `2026-12-29-fase-3a-checkout.md`.

**Feito:** parte 3b (Mercado Pago com PIX e cartão: provider, webhook assinado, reconciliação, página de retorno, marcas no pedido e "Pagamentos sem pedido", estorno pelo cancelamento no admin), com testes contra uma API do MP simulada. Ver `2026-12-29-fase-3b-mercadopago.md` e [`mercadopago-sandbox.md`](../../operacao/mercadopago-sandbox.md).

**Pendente da 3b, o responsável precisa saber:**
- Aceite no sandbox: itens 1 (cartão `APRO`), 4 (assinatura errada recusada; avisos repetidos do MP caem no mesmo pedido, conferido nos logs) e 8 (testes) feitos em 2026-12-31. **Os itens 2, 3, 5, 6 e 7 ficam para antes do go-live** (decisão do responsável, 2026-12-31). Nele, confirmar também que `ticket` é o boleto e onde configurar as parcelas sem juros.
- Antes de produção: credenciais de produção, URL fixa na AWS (a Fase 5 é a próxima) e conferir a configuração das parcelas sem juros.
- **Antes da produção** (revisão final da 3b, M7 a M9):
  - Orders mortas (`expired`/`canceled`) mantêm a sessão do Medusa `pending`, e o job as consulta a cada 2 min por 48 h. Só as 50 mais novas entram por rodada: com muitos checkouts abandonados, um PIX antigo pago tarde pode ficar sem vez se o webhook se perder. Marcar a sessão como `canceled`/`error` quando a Order for terminal, ou revezar pela última consulta.
  - ~~`pp_system_default` continua na região fora de produção (só o seed o tira). Durante o sandbox, o backend no túnel aceita uma sessão dele e gera pedidos sem pagamento no banco de dev. Conferir no boot de produção que a região da Yespack não o lista.~~ Resolvido na parte 5a (o `seed:store` roda a cada deploy e o tira em produção).
  - ~~`MERCADOPAGO_API_URL` é aceito em produção: recusar outro valor que não `https://api.mercadopago.com` com `NODE_ENV=production`, e validar `STORE_PUBLIC_URL` como http(s).~~ Resolvido na parte 5a.

**Pendências da 3b** (menores):
- Texto de falha de pagamento repetido em 3 lugares.
- Uma falha do sync pode aparecer como "Pagamento recebido, estamos confirmando".
- Pedido acima do estoque emite dois `product-variant.updated`.
- Marcas gravadas por leitura e escrita de `order.metadata`.
- A marca "acima do estoque" também aparece em variante com encomenda ligada de propósito.

**Feito:** parte 3c no código (frete do Melhor Envio no carrinho e no checkout, volumes de até 30 kg, frete grátis no admin, quadro "Frete" no pedido, contrato [`frete.md`](../../contratos/frete.md)), com testes contra uma API simulada. Aceite no sandbox feito com o responsável em 2026-12-31 (frete por CEP e quantidade, frete grátis, pedido `APRO` e quadro "Frete" no admin; o Melhor Envio fora do ar fica com os testes automáticos). No aceite saíram três ajustes do carrinho, já em `main`: pausa de 1 s na quantidade, spinner no frete e opções do mais barato ao mais caro ([design](../specs/2026-12-31-carrinho-pausa-quantidade-design.md)). Ver `2026-12-30-fase-3c-melhor-envio.md`. A compra da etiqueta e a NF-e são do FacilWork (Fase 4).

**Feito no código:** parte 3d (e-mails do pedido pelo Amazon SES: confirmação, envio, cancelamento e aviso ao dono; quadro "E-mails" no admin com reenvio e correção do endereço; identidade do SES no CDK e registros de DNS no script da Cloudflare; contrato [`emails.md`](../../contratos/emails.md)), com testes contra um SES simulado. Aceite na homologação feito com o responsável em 2027-01-01: caixas `contato@` e `pedidos@` no Google Workspace, `cdk deploy`, DNS na Cloudflare (DKIM do SES e do Google, MAIL FROM `envio.`, DMARC `p=reject`); confirmação, aviso ao dono, envio sem e com rastreio, cancelamento, falha com **Reenviar** e correção do endereço, resposta chegando a `contato@`; SPF, DKIM e DMARC passando. No aceite saiu uma correção, já em `main`: o e-mail de cancelamento mostrava R$ 0,00 e passou a mostrar o total original do pedido. Ver [`homologacao.md`](../../operacao/homologacao.md#e-mails-amazon-ses-e-google-workspace). Ver `2026-12-31-fase-3d-emails-ses.md`.

**Pendências menores da 3d** (nenhuma impede o lançamento):
- Migrar `@react-email/components` (descontinuado) para o sucessor `react-email`.
- A falha transitória do SES é tentada de novo dentro do envio pelo SDK da AWS (até 3 tentativas); se ainda falhar, o e-mail fica como "Falhou" em `email_errors` e o dono usa "Reenviar". O evento não tenta de novo, porque os eventos do core saem com uma tentativa só.
- Variável `id` sombreada na stack da loja do CDK (`infra/cdk/lib/store-stack.ts`).
- Desestruturação frágil num teste de `main` do `infra/cloudflare`.
- Se o SES aceitar o e-mail e a resposta se perder (tempo esgotado), a nova tentativa do SDK pode mandar o mesmo e-mail duas vezes. Raro; aceito, porque um e-mail repetido pesa menos que um que não sai.
- ~~Fases anteriores ainda gravam no log o texto cru do erro (`mercadopago-webhook.ts`, `sync-option-attributes.ts`, `recalculate-wholesale-on-price-change.ts`). Trocar pelo nome do erro, como já fazem os e-mails e o `scrub-cart-buyer.ts`.~~ Resolvido na parte 5b.

**Antes do lançamento, herdado da 3c:**
- `MELHORENVIO_ENVIRONMENT=production`, com um token de produção (parâmetros no SSM, ver [`homologacao.md`](../../operacao/homologacao.md)).
- Dados de envio reais dos produtos (folha aberta, espessura, peso ou gramatura, prazo de produção).
- ~~CEP de origem real.~~ Resolvido na parte 3c (Botucatu/SP, CEP 18609-370, no `profile.json`).
- Nome do local de estoque ainda é "Fábrica (FICTÍCIO)": falta o responsável dar o nome. O seed acha o local pelo nome, então a troca precisa renomear o existente, e não só o perfil.

**Pendências menores da 3c (revisões; nenhuma impede o lançamento):**
- Conferir no sandbox: resposta do Melhor Envio com um único serviço pode vir como objeto, não lista (`lib/melhorenvio/client.ts`), e o perfil passaria a dar sempre "indisponível"; nome do campo de valor declarado (`insurance`) e ids dos serviços 1 a 4.
- Admin: o quadro de dados de envio do produto fica com o peso antigo depois de editar a variante na gaveta nativa, até recarregar a página (a consulta `["product-specs", id]` não é invalidada).
- Comprador que edita o carrinho à mão com Pix ou boleto pendente e o Melhor Envio fora: o Medusa tira o método de entrega e a conclusão falha (risco residual da regra de honrar o frete pago).
- Mudar endereço ou itens do carrinho chama o Melhor Envio sem limite por IP (só as rotas de frete e de cálculo têm limite).
- `honored_reason` diz `price_changed` quando o frete grátis passou para outro serviço mais barato, e `melhorenvio_unavailable` também quando o serviço só deixou de ser cotado; sem Melhor Envio, o registro guarda o preço e o prazo antigos junto dos volumes novos.
- Carrinho acima do limite (20.000 unidades ou 3.000 kg) aparece como `missing_data`, com mensagem que não explica o motivo.
- O seed regrava a cada deploy o endereço do local de estoque (admin perde a edição), pega a primeira zona de atendimento sem olhar o país e não confere mais que não duplica o fulfillment set, a zona e o perfil de envio; serviço tirado do perfil deixa a opção no banco (sem preço, escondida).
- Promoção de frete aplicada ao carrinho talvez seja descontada duas vezes no total (`cart-totals.tsx`); cotação lenta pode atrasar as ações de quantidade e cupom (`cart-freight.tsx`).
- Mínimo do frete grátis usa `item_total`, que inclui imposto: certo só enquanto a região BR não tiver impostos.
- `clientIp` confia em `x-forwarded-for` (padrão já existente).
- O gancho `beforePaymentAuthorization` do `completeCartWorkflow` é usado com cast (não está nos tipos do Medusa): conferir ao atualizar o Medusa (`freight.spec.ts` acusa).

**Para a 3c: frete grátis sazonal** (configurado no admin quando o responsável quiser; [spec da 3a](../specs/2026-12-29-fase-3a-checkout-design.md), "Registrado para a 3c"):
- Ligado ou desligado.
- Valor mínimo da compra, opcional (vazio = qualquer valor).
- Início e fim, opcionais; fora do período desliga sozinho.
- Com a regra ativa, a opção **mais barata** da cotação aparece como "Frete grátis" (R$ 0,00). As outras mantêm o preço. A etiqueta é comprada pelo preço real (a loja paga).
- Sem cotação (API fora do ar), não há frete grátis: vale a regra de não inventar preço.

**Herdado da parte 3a:**
- ~~Antes de produção (3c ou lançamento): remover ou desativar a "Entrega de teste [FICTÍCIO]" e o `testShipping` do perfil. O seed a cria sem conferir o ambiente.~~ Resolvido na parte 3c.
- Antes da 3b (pagamento):
  - `/carrinho` já mostra `?error=payment_failed|order_failed`: o retorno do provider deve usá-los.
  - O total pode mudar em outra aba depois de mostrado; o checkout finaliza sem comparar. Resolver antes de cobrar de verdade.
  - O resumo do checkout não se atualiza depois de uma recusa.
- ~~3c (frete e etiqueta), itens do seed e do frete:~~ Resolvidos na parte 3c.
  - ~~Local sem zona de atendimento dá `TypeError` sem explicação.~~
  - ~~O fulfillment set é achado pelo nome `<local> - envio`: um criado no admin com outro nome gera um segundo.~~
  - ~~O seed não atualiza uma opção de entrega existente.~~
  - ~~Rótulos "Padrão" e "Entrega padrão" fixos no código de plataforma.~~
  - ~~"Frete a escolher" pisca por cerca de 100 ms no resumo.~~ (falta conferir no navegador)
  - ~~Um 404 da BrasilAPI (só quando o ViaCEP falhou) fica 24 h em cache como CEP inexistente.~~
- Fase 4:
  - O backend confere só o comprador e o telefone (não valida número nem bairro): validar o endereço antes da nota e da etiqueta, e resolver `ibge_code` quando faltar.
- Higiene de testes:
  - `it.each` de recusa do comprador sem a mensagem esperada em cada caso; teste do 400 sem conferir a mensagem.
  - `expect.anything()` na leitura do pedido confirmado, onde cabe conferir os campos e o cache.
  - Nome de teste que não diz o que o teste confere.
  - Teste instável `quote-form`/`buy-box` (cerca de 1 em 4 rodadas completas).
  - PJ sem teste na camada de dados do checkout (a leitura do pedido confirmado já tem).
  - Lane de testes do `/verify` para este repositório.
- Polimento da loja:
  - `lookupCepAction` e as ações validam fora do `try` (payload malformado lança).
  - Consulta de CEP com menos de 8 dígitos devolve `unavailable` em vez de recusar.
  - Trocar PF e PJ mantém o documento digitado; o resumo do comprador mostra o documento sem formatação depois de recarregar.
  - Texto digitado na seção aberta se perde se o carrinho sair da regra em outra aba.
  - Rua e bairro salvos contam como digitados depois de recarregar: trocar o CEP não os sobrescreve.
  - `SectionError` renderiza um `role="alert"` vazio.
  - Cupom aparece no resumo do checkout, mas só se aplica ou remove no `/carrinho`; o código não aparece no pedido confirmado.
  - Fonte mono e regras de label flutuante sobrando no `globals.css`; alias `types/*` sobrando; `NEXT_PUBLIC_STRIPE_KEY` aparentemente sem uso no `.env.template`.

**Aceite:** `YESPACK_PROJETO.md` Fase 3 — compras sandbox aprovada, rejeitada, repetida e reembolsada não duplicam pedido, pagamento ou etiqueta; frete varia com CEP/volume.
**🛑 Do responsável:** credenciais **sandbox** Mercado Pago e Melhor Envio; domínio/remetente para verificar no SES (sandbox do SES serve no início); CEP de origem (pode ser fictício em sandbox).

## Fase 4 — Integração FacilWork

**Entrega:**
- `docs/integrations.md` com o contrato (payloads, HMAC, `event_id`, versão/`occurred_at`, códigos de resposta, retentativa).
- Endpoint no Medusa para eventos do FacilWork: `product.upserted` (SKU inexistente: cria o produto como **rascunho**, com dados técnicos e fotos; produto existente: nunca sobrescreve, só o estoque é sincronizado; ver [contrato](../../contratos/produto-especificacoes.md), decisão da Fase 2a, 2026-12-28), `inventory.updated` (saldo; SKU desconhecido fica pendente e é reprocessado), `fulfillment.updated`.
- Envio ao FacilWork: `order.created` (só pedido pago), `payment.updated`, com retentativa/backoff e fila de falhas auditável.
- Etiqueta no Melhor Envio e NF-e pelo FacilWork, a partir do [frete do pedido](../../contratos/frete.md) (serviço, volumes, valores e `honored`), sem comprar a mesma etiqueta duas vezes; o rastreio volta por `fulfillment.updated`.
- Job de reconciliação periódica (estoque e pedidos).
- Primeira sincronização de catálogo em **modo simulação** com relatório.
**Aceite:** `YESPACK_PROJETO.md` Fase 4 — pedido aprovado chega uma única vez ao ERP; estoque e status reconciliam após falha simulada; evento antigo não regride estado.
**🛑 Do responsável:** implementar o lado FacilWork (worker POST para o Medusa, endpoint de recebimento de pedidos) e fornecer ambiente/credenciais de teste.

## Fase 5 — Infra AWS, deploy e procedimento "nova loja"

**Entrega:**
- `infra/cdk/` (AWS CDK TypeScript), conta AWS própria do e-commerce (`facilecommerce`, no AWS Organizations; decisão de 2026-12-30, separada do FacilWork), `us-east-1`, tag `project=facilecommerce`, IAM próprio (sem usar `facilwork-erp-backend-user`): VPC/SG, EC2 t4g.small, RDS Postgres db.t4g.micro (20 GB gp3, backups), S3, SES, SSM Parameter Store, alarmes CloudWatch.
- Imagem Docker arm64 do backend; compose de produção (proxy HTTPS, Redis, um serviço Medusa por loja); deploy via GitHub Actions com migrations por loja e rollback documentado.
- `infra/scripts/new-store` + `docs/stores.md`; validação criando loja de teste numa **EC2 temporária** destruída depois.
- DNS na Cloudflare; **Cloudflare Access** no subdomínio do admin; Store API e webhooks fora do Access.
- Sentry (backend + loja), logs estruturados sem dados pessoais.
- `docs/runbook.md`: deploy, rollback, restauração de backup, rotação de segredos.
**Dividida (2026-12-30):** 5a (homologação: AWS, deploy, Cloudflare e Vercel), spec `docs/superpowers/specs/2026-12-30-fase-5a-homologacao-design.md`. 5b antes do lançamento: "nova loja", Sentry e logs, restauração de backup, runbook.
**Aceite:** loja de teste criada só com script + doc, sem tocar no código; backup do RDS restaurado com sucesso.
**Herdado da Fase 1 (obrigatório):**
- ~~`STORE_PROFILE_PATH` absoluto e o perfil montado ou copiado na imagem (o servidor do build roda de `.medusa/server`; `stores/` não é copiado).~~ Resolvido na parte 5a.
- ~~A validação de ambiente não pode bloquear o build da imagem (`NODE_ENV=production` só em runtime, ou pular as checagens no build).~~ Resolvido na parte 5a.
- ~~Tornar `NODE_ENV` obrigatório e rejeitar CORS em forma de regex que aceite qualquer origem.~~ Resolvido na parte 5a.
- ~~Job de CI que sobe `medusa start` a partir do build com `NODE_ENV=production`.~~ Resolvido na parte 5a.
- ~~Triagem do `pnpm audit` (1 crítica, 32 altas) antes do deploy e, na Fase 3, antes de ativar pagamentos.~~ Resolvido na parte 5a. Ver [`pnpm-audit.md`](../../operacao/pnpm-audit.md).
- ~~Script `seed:store` re-executável e seguro em produção, com busca por `metadata.profile_slug`.~~ Resolvido na parte 5a.

**Feito:** parte 5a no código (CDK, imagem, deploy pelo GitHub Actions, script da Cloudflare, proteção da loja e documentação). **A criação real dos recursos na AWS, na Cloudflare e na Vercel e o aceite ainda não foram feitos** (Task 9 do plano). Ver `2026-12-30-fase-5a-homologacao.md` e [`homologacao.md`](../../operacao/homologacao.md).

**Pendências da 5a** (menores):
- `MERCADOPAGO_API_URL` com barra no fim passa na validação e gera `//` no caminho.
- O `seed:store` renomeia uma loja sem marca qualquer quando há várias: limitar ao caso de uma só.
- O teste do `seed:store` deixa uma linha de pagamento na saída.
- O middleware da loja não confere `/api`, `/.well-known`, `/images` e `/assets`: rotas `/api` futuras ficam sem a checagem de origem.
- O backend valida o ambiente a cada requisição com limite de envios.
- O teste do middleware imita o `matcher` do Next com uma regex.
- A checagem de `.env` na imagem (`image-hygiene.sh`) pode passar em erro e o caso positivo nunca foi exercitado.
- O seed por `medusa exec` loga `Workflow recalculate-wholesale-prices not found` a cada deploy.
- O `deploy.sh` não apara as linhas do `yespack.env`; falta `.gitattributes` com `eol=lf` para `infra/host/*`.
- O Caddy reinicia duas vezes por deploy.
- Faltam testes do `deploy.sh`: falha do seed, falha do SSM antes da cópia, primeiro deploy sem `current`.
- Releases que falharam contam entre as 5 guardadas no servidor.
- Sem `cfn-signal`: falha no preparo do servidor passa em silêncio.
- As regras IPv6 do security group não têm efeito (a instância não tem IPv6).
- No CI, o `deploy` falha antes de mostrar a saída se a invocação do SSM nunca aparecer.
- Dois pushes seguidos podem publicar fora de ordem.
- A saída do deploy vai para o log público do Actions: depende de o `deploy.sh` não imprimir segredos.
- A tag `project` é aplicada duas vezes no CDK.
- A regra que protege as exportações recusa qualquer arquivo com `-exports-` no nome.
- Script da Cloudflare: aplicativo achado só pelo domínio é substituído sem destaque na simulação; incluir regra numa fase que já tem regras não tem teste; falha de rede aparece como "token inválido"; a paginação depende de `total_pages`; se a gravação no SSM falhar, o certificado emitido fica órfão (o erro deveria pedir para revogar).

**Feito no código:** parte 5b (várias lojas no mesmo servidor com usuário de banco por loja, `new-store` e [`stores.md`](../../stores.md), Sentry no backend e na loja, logs sem dados pessoais, [`runbook.md`](../../runbook.md) e permissão para restaurar o backup). **O aceite ainda não foi feito** (Task 11 do plano): aplicar a política IAM, `cdk deploy` e deploy, Sentry com DSN, loja `teste` criada e removida pelo guia e restauração do backup. Ver `2027-01-01-fase-5b-multiloja-observabilidade.md`.

**Pendências menores da 5b:**
- A métrica de saúde e o alarme `facilecommerce-backend-health` só cobrem a Yespack (`health-metric.sh` confere só a porta 9000; o timer vem do user data, que não reaplica).
- Os canais de pub/sub do Redis são compartilhados entre as lojas, mesmo com um banco do Redis para cada.
- O `pnpm dev` da raiz (`pnpm -r`) precisa do `packages/observability` compilado antes.
- Erros capturados no webhook do Mercado Pago, nos jobs e nos subscribers vão só para o log, não para o Sentry.
- O tratador de erros padrão do Medusa grava no log a mensagem inteira dos erros 5xx.
- Na reemissão do certificado de origem, a chave é gravada antes do certificado: se falhar no meio, rode o script de novo antes de qualquer deploy.
- Duas lojas com o mesmo `email.domain` não são recusadas.
- O perfil de loja só aceita endereço do Brasil.
- Remover uma loja exige apagar segredo, grupo de logs e parâmetros, o que o usuário de deploy não pode: o responsável faz.

**🛑 Do responsável:** aprovar criação dos recursos AWS (custo ~US$ 35/mês); acesso à zona DNS na Cloudflare; e-mails autorizados no Access.

## Fase 6 — Lançamento Yespack

**Antes do lançamento, herdado da 5a:**
- RDS: incluir o certificado da CA da AWS e usar `sslmode=verify-full` no `DATABASE_URL` e no `psql` do deploy (hoje cifra sem conferir o servidor).
- Remover a liberação `DEMO_SEED_ALLOW_PRODUCTION`.
- Zerar o banco (tirar os dados de demonstração e de teste: produtos `[FICTÍCIO]`, pedidos e pagamentos do aceite da 5a; combinado com o responsável em 2026-12-30).
- Apagar do S3 as exportações CSV antigas, que têm dados pessoais. Não há regra de expiração (o S3 não filtra pelo meio do nome): precisa de uma rotina no backend.
- O M7 da 3b (Orders mortas no job de reconciliação), acima em "Antes da produção".

**Antes do lançamento, herdado da 3d:**
- Pedir à AWS o acesso de produção do SES (a conta começa no sandbox e só envia a endereços verificados).
- Concedido o acesso, restringir o recurso da política de envio (`infra/cdk/lib/store-stack.ts`) de `identity/*` de volta à identidade do domínio `yespack.com.br`.

**Entrega:** dados reais (catálogo via sincronização FacilWork com simulação aprovada, fotos, preços, faixas de atacado), páginas de políticas e dados empresariais (LGPD, CDC, Decreto 7.962/2013), testes E2E mobile/desktop, carga básica, checklist de segurança, projeto Vercel com domínio, Google Merchant Center (após validar feed), credenciais **live**.
**Aceite:** checklist de produção aprovado e **pedido piloto real autorizado**, rastreável do checkout à expedição.
**🛑 Do responsável:** todos os dados de `YESPACK_PROJETO.md` §12; revisão de políticas/fiscal com contador; autorização explícita para credenciais live e para o pedido piloto.

## Fase 7 — Loja UK

**Marca pronta:** MakeCub, em `docs/brand/makecub/` e `packages/ui` (tema `makecub`). Plano: `docs/superpowers/plans/2026-12-29-identidade-visual-makecub.md`. O site será feito em trabalho próprio.

**Entrega:** escolha do agregador de frete UK (preferência atual ShipStation; Sendcloud se houver UE) e provider correspondente; Stripe; perfil `stores/<uk>/` (GBP, VAT); extração de `packages/storefront-core` com o que for comum entre as duas lojas; app Next.js próprio da loja UK; políticas UK GDPR/consumer law; EC2 → t4g.medium se necessário (🛑 custo).
**Aceite:** pedido de teste UK ponta a ponta em sandbox, isolado da Yespack.
**🛑 Do responsável:** ramo, marca, empresa UK, contas Stripe e frete, domínio.

---

## Decisões de planejamento (do autor do plano, para conferência)

- `packages/ui` nasce na Fase 2 (primeiro uso real do shadcn). `packages/storefront-core` só é extraído na Fase 7, quando existe a segunda loja para saber o que é realmente comum — evita abstrair cedo demais. O design prevê o pacote; só o momento muda.
- Validação do procedimento "nova loja" depende da infra AWS, por isso está junto da Fase 5.
- E-mail (SES) entra na Fase 3 porque os e-mails de pedido fazem parte do aceite do checkout.
