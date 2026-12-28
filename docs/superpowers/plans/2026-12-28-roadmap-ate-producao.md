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
**Aceite:** `YESPACK_PROJETO.md` Fase 2 — no celular, encontrar produto, escolher quantidade, ver preço correto por faixa e adicionar ao carrinho sem violar regras; preço adulterado no browser é ignorado pelo servidor.
**🛑 Do responsável:** logotipo, cores, tipografia e fotos (pode seguir com placeholders identificados como fictícios até chegarem).

## Fase 3 — Checkout, pagamento, frete e e-mail (sandbox)

**Entrega:**
- Módulo `mercadopago` (payment provider, Checkout Pro, PIX + cartão), webhooks com assinatura verificada + consulta à API, idempotência, todos os estados (aprovado, pendente, expirado, rejeitado, reembolsado, repetido, fora de ordem).
- Módulo `melhor-envio` (fulfillment provider): cotação por CEP e volumes, cache curto, erro recuperável sem preço inventado; compra de etiqueta só após pagamento + confirmação, protegida contra duplicidade; rastreio.
- Checkout visitante com CPF/CNPJ e endereço brasileiro (CEP).
- E-mails transacionais via **Amazon SES** (provider de notificação): confirmação, pagamento, envio/rastreio.
- Webhooks de sandbox chegando ao backend local via **Cloudflare Tunnel**.
**Aceite:** `YESPACK_PROJETO.md` Fase 3 — compras sandbox aprovada, rejeitada, repetida e reembolsada não duplicam pedido, pagamento ou etiqueta; frete varia com CEP/volume.
**🛑 Do responsável:** credenciais **sandbox** Mercado Pago e Melhor Envio; domínio/remetente para verificar no SES (sandbox do SES serve no início); CEP de origem (pode ser fictício em sandbox).

## Fase 4 — Integração FacilWork

**Entrega:**
- `docs/integrations.md` com o contrato (payloads, HMAC, `event_id`, versão/`occurred_at`, códigos de resposta, retentativa).
- Endpoint no Medusa para eventos do FacilWork: `product.upserted` (cria/atualiza produto/variante por SKU como **rascunho**, sem sobrescrever campos do Medusa), `inventory.updated` (saldo; SKU desconhecido fica pendente e é reprocessado), `fulfillment.updated`.
- Envio ao FacilWork: `order.created` (só pedido pago), `payment.updated`, com retentativa/backoff e fila de falhas auditável.
- Job de reconciliação periódica (estoque e pedidos).
- Primeira sincronização de catálogo em **modo simulação** com relatório.
**Aceite:** `YESPACK_PROJETO.md` Fase 4 — pedido aprovado chega uma única vez ao ERP; estoque e status reconciliam após falha simulada; evento antigo não regride estado.
**🛑 Do responsável:** implementar o lado FacilWork (worker POST para o Medusa, endpoint de recebimento de pedidos) e fornecer ambiente/credenciais de teste.

## Fase 5 — Infra AWS, deploy e procedimento "nova loja"

**Entrega:**
- `infra/cdk/` (AWS CDK TypeScript), conta AWS do FacilWork, `us-east-1`, tag `project=facilecommerce`, IAM próprio (sem usar `facilwork-erp-backend-user`): VPC/SG, EC2 t4g.small, RDS Postgres db.t4g.micro (20 GB gp3, backups), S3, SES, SSM Parameter Store, alarmes CloudWatch.
- Imagem Docker arm64 do backend; compose de produção (proxy HTTPS, Redis, um serviço Medusa por loja); deploy via GitHub Actions com migrations por loja e rollback documentado.
- `infra/scripts/new-store` + `docs/stores.md`; validação criando loja de teste numa **EC2 temporária** destruída depois.
- DNS na Cloudflare; **Cloudflare Access** no subdomínio do admin; Store API e webhooks fora do Access.
- Sentry (backend + loja), logs estruturados sem dados pessoais.
- `docs/runbook.md`: deploy, rollback, restauração de backup, rotação de segredos.
**Aceite:** loja de teste criada só com script + doc, sem tocar no código; backup do RDS restaurado com sucesso.
**Herdado da Fase 1 (obrigatório):**
- `STORE_PROFILE_PATH` absoluto e o perfil montado ou copiado na imagem (o servidor do build roda de `.medusa/server`; `stores/` não é copiado).
- A validação de ambiente não pode bloquear o build da imagem (`NODE_ENV=production` só em runtime, ou pular as checagens no build).
- Tornar `NODE_ENV` obrigatório e rejeitar CORS em forma de regex que aceite qualquer origem.
- Job de CI que sobe `medusa start` a partir do build com `NODE_ENV=production`.
- Triagem do `pnpm audit` (1 crítica, 32 altas) antes do deploy e, na Fase 3, antes de ativar pagamentos.
- Script `seed:store` re-executável e seguro em produção, com busca por `metadata.profile_slug`.

**🛑 Do responsável:** aprovar criação dos recursos AWS (custo ~US$ 35/mês); acesso à zona DNS na Cloudflare; e-mails autorizados no Access.

## Fase 6 — Lançamento Yespack

**Entrega:** dados reais (catálogo via sincronização FacilWork com simulação aprovada, fotos, preços, faixas de atacado), páginas de políticas e dados empresariais (LGPD, CDC, Decreto 7.962/2013), testes E2E mobile/desktop, carga básica, checklist de segurança, projeto Vercel com domínio, Google Merchant Center (após validar feed), credenciais **live**.
**Aceite:** checklist de produção aprovado e **pedido piloto real autorizado**, rastreável do checkout à expedição.
**🛑 Do responsável:** todos os dados de `YESPACK_PROJETO.md` §12; revisão de políticas/fiscal com contador; autorização explícita para credenciais live e para o pedido piloto.

## Fase 7 — Loja UK

**Entrega:** escolha do agregador de frete UK (preferência atual ShipStation; Sendcloud se houver UE) e provider correspondente; Stripe; perfil `stores/<uk>/` (GBP, VAT); extração de `packages/storefront-core` com o que for comum entre as duas lojas; app Next.js próprio da loja UK; políticas UK GDPR/consumer law; EC2 → t4g.medium se necessário (🛑 custo).
**Aceite:** pedido de teste UK ponta a ponta em sandbox, isolado da Yespack.
**🛑 Do responsável:** ramo, marca, empresa UK, contas Stripe e frete, domínio.

---

## Decisões de planejamento (do autor do plano, para conferência)

- `packages/ui` nasce na Fase 2 (primeiro uso real do shadcn). `packages/storefront-core` só é extraído na Fase 7, quando existe a segunda loja para saber o que é realmente comum — evita abstrair cedo demais. O design prevê o pacote; só o momento muda.
- Validação do procedimento "nova loja" depende da infra AWS, por isso está junto da Fase 5.
- E-mail (SES) entra na Fase 3 porque os e-mails de pedido fazem parte do aceite do checkout.
