# facilecommerce — Plataforma multi-loja de e-commerce (Medusa v2 + Next.js) — Design

**Data:** 28/12/2026
**Status:** rascunho para aprovação
**Nome:** facilecommerce · **Código/CI:** GitHub + GitHub Actions
**Origem:** `YESPACK_PROJETO.md` (especificação inicial da loja Yespack) + decisões tomadas em conversa com o responsável (David).

Este documento **amplia** o `YESPACK_PROJETO.md`: o projeto deixa de ser "a loja Yespack" e passa a ser uma **plataforma reutilizável para vários e-commerces**, na qual a Yespack é a primeira loja e uma loja no Reino Unido (outro ramo) é a segunda prevista. Tudo o que o `YESPACK_PROJETO.md` define sobre a Yespack (catálogo, UX, Mercado Pago, Melhor Envio, FacilWork, segurança, testes mínimos, critérios de aceite) continua valendo, salvo onde este documento diz o contrário.

---

## 1. Intenção e porquê

- O responsável quer lançar a loja própria da Yespack (fabricante de embalagens; varejo e atacado) e, em seguida, outras lojas — incluindo uma no Reino Unido, de outro ramo — **sem refazer backend, integrações e infraestrutura a cada loja**.
- A meta é que subir uma loja nova seja, em essência: rodar um procedimento padronizado para criar a instância de backend, configurar a loja no admin e **construir o frontend dela**.
- Cada empresa/loja deve ficar **isolada** (dados, admin, pagamentos, clientes), mas compartilhando a mesma infraestrutura para manter o custo baixo.
- O responsável também desenvolve o **FacilWork** (ERP próprio), que será a fonte operacional de estoque/SKU e receberá os pedidos. Os dois lados da integração podem ser desenhados juntos.

## 2. Objetivos, não-objetivos e anti-objetivos

### Objetivos
1. **Plataforma base**: um monorepo com o backend Medusa v2 (com módulos reutilizáveis) e pacotes compartilhados de frontend.
2. **Yespack em produção** com o escopo MVP do `YESPACK_PROJETO.md` §2 (PIX/cartão via Mercado Pago, frete Melhor Envio, atacado por quantidade, integração FacilWork, e-mails, páginas institucionais, SEO, observabilidade).
3. **Procedimento de nova loja** documentado e automatizado (script), testado criando uma segunda instância.
4. **Loja UK** planejada na mesma estrutura: Stripe, agregador de frete britânico, GBP, IVA (VAT). Implementada após a Yespack estar no ar.

### Não-objetivos (agora)
- Multi-tenant dentro de um único Medusa (descartado — ver §4.2).
- ECS/Fargate, Kubernetes, autoscaling, multi-AZ.
- Área B2B com aprovação de lojistas, orçamento de personalizadas, recuperação de carrinho, automação fiscal completa (pós-MVP, conforme `YESPACK_PROJETO.md` §2).
- Kits/pacotes cadastrados como produto (ver §6.1).
- Um "construtor de lojas" genérico ou tema único configurável para todas as lojas.

### Anti-objetivos (seria fracasso mesmo funcionando)
- Dados de uma loja visíveis ou acessíveis a partir de outra (admin, banco, API, logs, bucket).
- Preço, desconto ou frete decidido pelo navegador; frete inventado quando a API falha.
- Pedido, pagamento ou etiqueta duplicados; venda sem estoque confirmado em SKU compartilhado.
- Plataforma tão acoplada à Yespack que a loja UK exija fork do backend.
- Custo fixo de infraestrutura muito acima do combinado sem decisão explícita do responsável.

## 3. Restrições

- **Stack**: Medusa v2 (starter oficial `medusajs/dtc-starter`, hoje Medusa 2.25.5, Next.js 16.5.1, React 19, pnpm 10, turbo, Node ≥ 22.23.4), TypeScript strict, Tailwind + shadcn/ui.
- **Hospedagem**: frontends na **Vercel**; backend na **AWS `us-east-1`** (região escolhida pelo responsável; parametrizada para eventual migração).
- **Orçamento**: infra de backend alvo ~US$ 35/mês com uma loja (ver §7). Mudanças de tamanho só com aprovação.
- **Regras do `YESPACK_PROJETO.md` §1** continuam: fases pequenas com commits revisáveis; sem segredos no Git; sandbox/mocks explicitamente identificados; nada de cobrança real, compra de etiqueta, publicação ou importação de dados reais sem aprovação explícita; lint, typecheck, testes e build ao fim de cada fase.
- **Decisões**: o responsável pediu explicitamente que nenhuma decisão de produto/arquitetura seja tomada sem consultá-lo. Itens marcados "decisão do construtor" (§10) são de baixo impacto; qualquer coisa que mude o que é entregue volta ao responsável.

## 4. Abordagens consideradas

### 4.1 Hospedagem do backend na AWS

| Opção | Descrição | Custo aprox. (us-east-1) | Escolha |
|---|---|---|---|
| A | Uma EC2 com tudo em Docker (Medusa, Postgres, Redis) | ~US$ 20/mês | Descartada: backup e durabilidade do banco ficam por conta própria, inaceitável para pedidos/pagamentos. |
| **B enxuta** | EC2 t4g.small (Medusa + Redis em Docker) + **RDS PostgreSQL** db.t4g.micro gerenciado + S3 | **~US$ 35/mês** | **Escolhida.** Banco gerenciado com backup automático e PITR; resto simples. |
| B completa | Igual à B, com EC2 t4g.medium e ElastiCache | ~US$ 60–65/mês | Caminho de crescimento, sem migração de dados. |
| C | ECS Fargate + RDS + ElastiCache + ALB | ~US$ 110–160/mês | Descartada por ora: escala que a operação ainda não precisa. |

Região: comparado `us-east-1` vs `sa-east-1` (São Paulo ~50–60% mais caro). Escolhido `us-east-1`; com a loja UK prevista, a posição também é razoável (~120 ms Brasil, ~80 ms Londres).

### 4.2 Modelo multi-loja

| Modelo | Descrição | Escolha |
|---|---|---|
| 1 | Um único Medusa para todas as lojas (sales channels/regiões) | Descartado: mistura empresas no mesmo admin/banco, sem isolamento de permissões por loja; complica contabilidade, LGPD/UK GDPR; falha derruba todas. |
| **2** | **Mesmo código de backend; uma instância Medusa + um banco por loja; infra compartilhada** | **Escolhido pelo responsável.** Isolamento total de dados e admin; custo marginal ≈ RAM por instância. |
| 3 | Infra totalmente separada por loja | Descartado por custo; reavaliar só se uma empresa exigir conta AWS própria. |

### 4.3 Preço de atacado

- Descontos por quantidade **do mesmo modelo (variante)**; modelos diferentes **não somam** (decisão do responsável).
- Portanto usa-se o **preço por faixa de quantidade nativo do Medusa** (preços com `min_quantity`/`max_quantity` no price set da variante). Nenhum workflow de pricing customizado.
- Alternativa descartada: regra customizada somando o carrinho inteiro.

## 5. Arquitetura decidida

### 5.1 Visão geral

```mermaid
flowchart TD
    subgraph Vercel
      FY[Frontend Yespack]
      FU[Frontend UK - futuro]
    end
    subgraph AWS us-east-1
      subgraph EC2
        RP[Reverse proxy HTTPS]
        MY[Medusa Yespack server+worker]
        MU[Medusa UK - futuro]
        RD[(Redis)]
      end
      RDS[(RDS Postgres: db yespack, db uk)]
      S3[(S3: prefixo por loja)]
      SES[SES e-mail]
    end
    FY --> RP --> MY
    FU --> RP --> MU
    MY --> RDS & RD & S3 & SES
    MU --> RDS & RD & S3 & SES
    MY --> MP[Mercado Pago] & ME[Melhor Envio]
    MY <--> FW[FacilWork]
    MU --> ST[Stripe] & UKS[Agregador frete UK]
```

### 5.2 Monorepo

Base: `medusajs/dtc-starter` (respeitar sua organização; nomes abaixo são proposta).

```text
facilecommerce/
  apps/
    backend/                  # UM backend Medusa, usado por todas as lojas
      src/modules/
        mercadopago/          # payment provider
        stripe/               # (usar o provider oficial do Medusa, se adequado)
        melhor-envio/         # fulfillment provider
        <frete-uk>/           # fulfillment provider (fase UK)
        facilwork/            # conector ERP
      src/workflows/ subscribers/ api/ scripts/
      medusa-config.ts        # habilita módulos por variável de ambiente
    store-yespack/            # Next.js da Yespack (derivado do storefront do starter)
    store-<uk>/               # fase UK
  packages/
    storefront-core/          # cliente Medusa, carrinho, checkout, hooks, componentes base
    ui/                       # shadcn/ui + tokens; cada loja aplica o próprio tema
    shared/                   # tipos/contratos (ex.: contratos FacilWork)
  stores/
    yespack/                  # config da instância: .env.example, seed, região/moeda, flags
    <uk>/
  infra/
    docker/                   # Dockerfile do backend, compose da EC2, reverse proxy
    scripts/new-store.sh      # cria instância de loja (ver §8)
  docs/ architecture.md runbook.md integrations.md stores.md
```

### 5.3 Backend: um código, várias instâncias

- **Uma única imagem Docker** do backend (arm64, para EC2 Graviton), construída no CI e usada por todas as lojas.
- Cada instância recebe suas variáveis: `DATABASE_URL` (banco próprio), Redis próprio (DB lógico ou prefixo dedicado), segredos JWT/cookie próprios, CORS restrito ao(s) domínio(s) da loja, prefixo S3 próprio, credenciais de integrações próprias.
- **Módulos ligados por configuração**: `medusa-config.ts` registra providers conforme variáveis (ex.: `PAYMENT_PROVIDERS=mercadopago` na Yespack, `stripe` na UK; `FULFILLMENT_PROVIDERS=melhor-envio`; `FACILWORK_ENABLED=true`).
- Regras que só uma loja precisa entram no código comum como módulo/flag desligado por padrão. **Nunca** fork do backend por loja.
- Região, moeda, país, impostos e canal de vendas de cada loja vêm do seed da loja (`stores/<loja>/`).
- Admin do Medusa por instância (cada loja tem seus próprios usuários), exposto em subdomínio próprio e com proteção adicional (ver §7).

### 5.4 Frontend: um app por loja, peças compartilhadas opcionais

- Decisão do responsável: **cada loja tem seu próprio frontend**; às vezes as regras são iguais entre lojas, às vezes não.
- Por isso: `packages/storefront-core` e `packages/ui` oferecem peças **opcionais** (cliente/SDK do Medusa, carrinho, checkout, exibição de faixas de preço, componentes shadcn). Cada `apps/store-*` importa o que serve e implementa o que é próprio.
- Cada loja é um **projeto separado na Vercel**, com domínio e variáveis próprias (URL do backend da loja e publishable key da loja).
- O pacote comum não deve conter regra de negócio específica de loja; regras de preço/estoque/frete são sempre validadas no backend.

### 5.5 Integrações por loja

| Integração | Yespack | UK (futuro) |
|---|---|---|
| Pagamento | Mercado Pago — Checkout Pro (redirect), PIX + cartão; webhooks verificados e consulta à API antes de mudar estado (`YESPACK_PROJETO.md` §6) | Stripe |
| Frete | Melhor Envio — cotação por CEP e volumes, compra de etiqueta só após pagamento + confirmação (`YESPACK_PROJETO.md` §7) | Agregador britânico — **a decidir na fase UK**; preferência atual: ShipStation (custom provider no mesmo padrão do Melhor Envio). Sendcloud é alternativa se houver venda para UE. Shippo descartado (plugin só v1 e pacote npm comprometido). |
| ERP | FacilWork (ver §5.6) | A definir na fase UK |
| E-mail | Amazon SES, remetente por loja (domínio verificado) | Amazon SES |
| Moeda/impostos | BRL; dados fiscais conforme contador/FacilWork | GBP; VAT |

Fretes e pagamentos seguem o padrão de **provider plugável**: mesma interface do Medusa, escolhido por configuração da instância.

### 5.6 FacilWork

- Divisão de responsabilidade conforme `YESPACK_PROJETO.md` §8 (FacilWork: SKU, saldo vendável, produção, expedição, NF-e; Medusa: catálogo editorial, preço da loja, carrinho, pedido, pagamento).
- **Transporte**: webhooks assinados com HMAC nos dois sentidos + job periódico de reconciliação. FacilWork → Medusa: `inventory.updated`, `fulfillment.updated`. Medusa → FacilWork: `order.created` (apenas pedido pago), `payment.updated`.
- Deduplicação por `event_id`, versão/`occurred_at` para não regredir estado, retentativas com backoff, fila de falhas auditável.
- Como o responsável desenvolve o FacilWork, o contrato (payloads, autenticação, reserva de estoque) será escrito em `docs/integrations.md` e implementado nos dois lados. O lado FacilWork **não faz parte deste repositório**.
- Cada instância de loja tem credenciais FacilWork próprias.

**Estoque — decidido pelo responsável:**
- O FacilWork já possui um *worker* que, a cada venda (em qualquer canal), publica o novo saldo em todos os marketplaces; ele passará a fazer também um POST para o Medusa (`inventory.updated`). O Medusa **confia na sua cópia local do estoque**, mantida atualizada por esses eventos.
- **Não haverá endpoint de reserva no FacilWork** nem consulta síncrona no checkout. Venda simultânea no mesmo segundo em canais diferentes é **risco aceito** pelo responsável.
- O Medusa continua usando suas reservas nativas (ao criar o pedido) para não vender além do saldo local entre seus próprios clientes, e envia `order.created` ao FacilWork assim que o pagamento é confirmado, para que o worker propague a baixa aos demais canais.
- Reconciliação periódica corrige divergências (ex.: evento perdido). Saldo recebido do FacilWork sobrescreve o local; eventos com versão/`occurred_at` mais antigos são ignorados.

**Catálogo — decidido pelo responsável:**
- O **FacilWork cria o produto no Medusa quando o SKU não existe**, com os dados técnicos e as fotos. Num produto que já existe, sincroniza só o estoque e nunca sobrescreve; o resto é livre para editar no admin. Ver o [contrato](../../contratos/produto-especificacoes.md) (decisão da Fase 2a, 2026-12-28).
- Produtos criados pelo FacilWork entram como **rascunho** e só são publicados por alguém no admin.
- `inventory.updated` para SKU ainda inexistente no Medusa é registrado e reprocessado depois da criação do produto (não é descartado em silêncio).
- A "importação com dry-run" do lançamento (`YESPACK_PROJETO.md` Fase 5) passa a ser a primeira sincronização FacilWork → Medusa em modo simulação, com relatório do que seria criado/alterado.

## 6. Modelo de catálogo e preços (Yespack)

### 6.1 Unidade e estoque
- Unidade de estoque = **1 caixa** (decisão do responsável; é como o FacilWork conta).
- **Sem kits/pacotes cadastrados.** O cliente escolhe a quantidade; o site aplica a faixa de preço.
- Cada modelo de caixa (medida × material × cor × visor) é uma **variante** com SKU estável compartilhado com o FacilWork e um único inventory item.

### 6.2 Faixas de atacado
- Preço por faixa de quantidade nativo do Medusa, por variante; modelos diferentes não somam (§4.3).
- Exemplo ilustrativo (valores fictícios): 1–19 un. R$ 1,20 · 20–99 un. R$ 0,95 · 100+ un. R$ 0,80.
- **Configuração pelo admin — decidido pelo responsável:** uma tela **"Atacado"** customizada no admin do Medusa (rota/widget de admin + módulo próprio) onde se definem as **faixas padrão da loja** (ex.: 20+ = −10%, 100+ = −20%, sobre o preço base) e, opcionalmente, **sobrescritas por produto/variante**. Ao salvar, um workflow grava/atualiza os preços por faixa **nativos** (`min_quantity`/`max_quantity`) nas variantes afetadas. Alterar faixas não exige deploy nem programador.
- Os valores reais das faixas ainda não estão definidos; o seed usa valores fictícios e a tela permite ajustar depois.
- A configuração é por instância (cada loja tem a sua); a tela faz parte do backend comum e pode ser desligada por flag em lojas sem atacado.
- Frontend mostra preço unitário, faixa atingida, total e "faltam N para o preço de atacado"; o backend recalcula tudo no carrinho/checkout.
- Quantidade mínima e múltiplo de compra (`min_order_qty`/`step_qty`) validados no backend, se usados.

## 7. Infraestrutura e operação

- **EC2 t4g.small** (Amazon Linux/Ubuntu ARM), Docker Compose: reverse proxy com HTTPS automático, Redis, e um serviço Medusa por loja.
- Para economizar RAM, cada loja pode rodar inicialmente em **modo `shared`** (server + worker no mesmo processo) e separar em `server`/`worker` quando a carga exigir — decisão do construtor, documentar.
- **RDS PostgreSQL db.t4g.micro**, single-AZ, 20 GB gp3, backup automático com retenção definida, **um banco e um usuário por loja** (usuário de uma loja não acessa o banco de outra). Rede privada; nunca exposto à internet.
- **S3**: um bucket com prefixo por loja e credenciais/políticas por loja, ou um bucket por loja — decisão do construtor, desde que o isolamento seja garantido. Imagens públicas servidas via URL do bucket/CDN.
- **Segredos**: fora do Git; na EC2 via arquivo `.env` por loja com permissão restrita ou AWS SSM Parameter Store (decisão do construtor; preferir SSM).
- **Admin — decidido pelo responsável:** contas individuais; subdomínio próprio por loja (ex.: `admin.<dominio>`); **Cloudflare Access (Zero Trust)** na frente do admin, liberando apenas e-mails autorizados por loja, antes do login do Medusa. As rotas da Store API e dos webhooks ficam fora do Access.
- **DNS:** domínios das lojas gerenciados na **Cloudflare** (decidido pelo responsável). HTTPS de origem via certificado de origem Cloudflare ou ACME no proxy (decisão do construtor).
- **CI/CD (GitHub Actions)**: lint, typecheck, testes, build; build da imagem arm64 e push para registro (ECR ou GHCR); deploy na EC2 por SSH/SSM com migrations por loja e rollback documentado. Frontends: deploy nativo da Vercel por projeto.
- **Observabilidade**: logs estruturados sem dados pessoais/segredos; Sentry (ou equivalente) no backend e frontends; alarmes básicos CloudWatch (CPU, disco, memória, status RDS).
- **Backups**: snapshots automáticos do RDS + teste real de restauração antes do lançamento (`YESPACK_PROJETO.md` §11).
- **Conta AWS — decidido pelo responsável:** a mesma conta AWS do FacilWork. Isolamento via IAM: usuário/role próprio da plataforma com permissões mínimas, recursos com tag `project=facilecommerce`, sem reutilizar credenciais do FacilWork (o usuário `facilwork-erp-backend-user` não deve ser usado pela plataforma).
- **Ambientes — decidido pelo responsável:** não haverá staging permanente. Fases 1–4 rodam localmente; webhooks de sandbox (Mercado Pago, Melhor Envio, FacilWork) chegam por **Cloudflare Tunnel** apontando para o backend local. Na fase 5, o procedimento de nova loja é validado numa **EC2 temporária**, destruída após o teste (custo de poucos dólares). Produção abriga apenas lojas reais.
- **Infraestrutura como código — decidido pelo responsável:** **AWS CDK em TypeScript**, no próprio monorepo (`infra/cdk/`). O CDK cria a infra compartilhada (VPC/security groups, EC2, RDS, S3, SES, SSM, IAM); o `new-store` cuida do que é por loja (banco/usuário, segredos no SSM, serviço no compose, rota no proxy), podendo usar parâmetros/saídas do CDK.
- **Crescimento**: EC2 → t4g.medium (≈ +US$ 12/mês) ao adicionar a segunda loja ou quando a memória exigir; Redis → ElastiCache; RDS → db.t4g.small. Nenhum passo exige migração de dados.

## 8. Procedimento "nova loja"

Script `infra/scripts/new-store.sh <slug>` (ou equivalente em TS), idempotente, que:
1. Cria banco e usuário próprios no RDS.
2. Gera segredos (JWT, cookie) e o arquivo/parâmetros de ambiente da loja a partir de `stores/<slug>/.env.example`.
3. Adiciona o serviço da loja ao compose e a rota ao reverse proxy (subdomínio de API/admin).
4. Sobe o container, roda migrations e o seed da loja (região, moeda, canal, publishable key).
5. Cria o primeiro usuário admin.
6. Imprime o que falta fazer manualmente: DNS, projeto Vercel, credenciais de integrações.

Acompanha um `docs/stores.md` com o checklist completo de lançamento de loja. **Critério de aceite:** criar uma segunda loja de teste do zero seguindo apenas o script e o doc, sem tocar no código do backend.

## 9. Roadmap até o ar

As fases do `YESPACK_PROJETO.md` §10 continuam, com ajustes para a plataforma:

| Fase | Conteúdo | Aceite |
|---|---|---|
| 1. Base | Monorepo a partir do dtc-starter; reorganização em `apps/backend`, `apps/store-yespack`, `packages/*`, `stores/yespack`; Postgres e Redis locais via Docker Compose; config por variáveis; seed Brasil/BRL com dados fictícios; CI com lint, typecheck, testes e build | Desenvolvedor novo sobe backend, admin e loja Yespack pelo README |
| 2. Catálogo e UX Yespack | Identidade visual (quando fornecida), navegação, produto, busca, filtros, faixas de atacado, carrinho | `YESPACK_PROJETO.md` Fase 2 |
| 3. Checkout e logística | Mercado Pago (sandbox), Melhor Envio (sandbox), webhooks via Cloudflare Tunnel, checkout visitante com CPF/CNPJ, e-mails SES, estados do pedido | `YESPACK_PROJETO.md` Fase 3 |
| 4. FacilWork | Contrato escrito, criação de produtos por SKU novo (rascunho), sem sobrescrever os existentes ([contrato](../../contratos/produto-especificacoes.md), decisão da Fase 2a, 2026-12-28), sincronização de estoque via POST do worker, exportação de pedidos pagos, reconciliação; testes via Cloudflare Tunnel | `YESPACK_PROJETO.md` Fase 4 |
| 5. Infra e procedimento de loja | AWS CDK (TypeScript), EC2 + RDS + S3 + SES, CI/CD de deploy, `new-store`, criação de loja de teste | Loja de teste criada só com script + doc |
| 6. Lançamento Yespack | Dados reais (com dry-run), políticas, SEO, testes E2E, backup restaurado, credenciais live com autorização | `YESPACK_PROJETO.md` Fase 5 |
| 7. Loja UK | Escolha do agregador de frete, Stripe, GBP/VAT, frontend próprio, políticas UK GDPR/consumer law | Pedido de teste UK ponta a ponta em sandbox |

## 10. Deixado ao construtor (baixo impacto; documentar a escolha)

- Nomes exatos de pastas/pacotes, desde que sigam a organização do starter.
- Modo `shared` vs `server`/`worker` por loja no início.
- Bucket único com prefixos vs bucket por loja (com isolamento garantido).
- `.env` com permissão restrita vs SSM Parameter Store (preferir SSM).
- Reverse proxy (Caddy/Traefik/Nginx).
- Registro de imagens (ECR/GHCR).
- Biblioteca de testes E2E (ex.: Playwright).
- Versão do Tailwind/shadcn compatível com o storefront do starter (o starter atual usa `tailwind.config.js`; avaliar migração para a versão suportada pelo shadcn atual).

## 11. Pendências do responsável

- Valores reais das faixas de atacado e regras de quantidade mínima por produto (configuráveis na tela "Atacado"; não bloqueiam o desenvolvimento).
- Dados de `YESPACK_PROJETO.md` §12 (domínio, marca, CNPJ, Mercado Pago, CEP de origem, catálogo, fiscal) — necessários só na hora de cada integração/lançamento.
- Agregador de frete UK (na fase UK).
