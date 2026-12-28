# Yespack Brasil — Plano de implementação do e-commerce

**Versão:** 1.0 | **Data:** 28/12/2026  
**Objetivo:** lançar a loja virtual própria da Yespack, fabricante de embalagens, com Next.js e Medusa v2, vendas B2C e atacado, PIX, frete e integração progressiva ao FacilWork.

## 1. Diretrizes para o desenvolvedor / agente de código

Use este documento como especificação inicial. Antes de gerar código, inspecione o repositório, verifique as versões suportadas e consulte a documentação oficial das integrações.

- Trabalhe por fases pequenas, com commits revisáveis, testes e critérios de aceite.
- Use TypeScript strict no frontend e backend.
- Não reimplemente o core do Medusa; prefira módulos, workflows, subscribers, providers e APIs customizadas.
- Use versões estáveis e corrigidas de segurança. Fixe versões via lockfile.
- Não implemente configurações fictícias como se fossem integrações reais. Use sandbox ou mocks explicitamente identificados.
- Não grave credenciais no Git; mantenha `.env.example` sem segredos.
- Não publique, cobre pagamentos reais ou compre etiquetas sem aprovação explícita.
- Não sobrescreva o estoque de produção ou importe dados reais antes de validar o mapeamento e realizar um dry-run.
- Ao concluir cada fase, atualize o README, registre decisões e execute lint, typecheck, testes e build.
- Faça primeiro uma loja funcional. Não implemente impressão 3D, configurador CAD, microserviços desnecessários ou um novo ERP.

## 2. Objetivos e escopo

### MVP obrigatório

- Loja responsiva em português do Brasil, moeda BRL.
- Catálogo de caixas para doces, brownies, bombons, presentes e embalagens sazonais.
- Produtos com imagens, medidas, material, cor, janela, conteúdo do pacote e disponibilidade.
- Variações, kits, preços por quantidade, busca e filtros.
- Carrinho e checkout como visitante, com cadastro opcional.
- Cotação de frete por CEP e prazo de produção quando aplicável.
- PIX e cartão via Mercado Pago.
- Administração de produtos, pedidos, clientes, promoções e estoque no Medusa.
- Confirmação de compra e rastreio por e-mail.
- Integração inicial de pedidos e estoque com FacilWork.
- Páginas institucionais e comerciais, segurança e observabilidade.

### Depois do MVP

- Área comercial B2B, preços negociados e aprovação de lojistas.
- Solicitação de orçamento para embalagens personalizadas.
- Recompra rápida, listas de compras e recuperação de carrinho.
- Automação fiscal completa, regras de produção avançadas, relatórios e remarketing.
- Versão UK com configuração e instância adequadas à empresa local.

## 3. Arquitetura

| Componente | Escolha |
|---|---|
| Storefront | Next.js App Router, React, TypeScript |
| UI | Tailwind CSS, shadcn/ui |
| Commerce | Medusa.js v2 (self-hosted inicialmente) |
| Dados | PostgreSQL |
| Eventos, cache e locks | Redis e providers de produção do Medusa |
| Imagens/documentos | Serviço S3-compatible, por exemplo Cloudflare R2 |
| Pagamento BR | Mercado Pago |
| Frete BR | Melhor Envio |
| E-mail | Resend ou equivalente |
| ERP | FacilWork (API REST, webhooks) |
| Infra | Docker, reverse proxy HTTPS, Cloudflare opcional |
| Monitoramento | Sentry ou equivalente, logs estruturados |

```mermaid
flowchart TD
    U[Cliente] --> S[Next.js Storefront]
    S --> M[Medusa Store API]
    A[Medusa Admin] --> M
    M --> DB[(PostgreSQL)]
    M --> R[(Redis)]
    M --> O[Object Storage]
    M --> P[Mercado Pago]
    M --> F[Melhor Envio]
    M <--> E[FacilWork]
    E <--> X[Shopee e outros marketplaces]
    M --> N[Notificacoes]
```

Começar com monorepo baseado no starter oficial. Não criar outro backend de commerce. O Medusa deve cuidar dos fluxos comerciais; o FacilWork deve cuidar da gestão operacional.

### Organização proposta

Respeite a organização do starter escolhido; adapte nomes se necessário.

```text
yespack-commerce/
  apps/
    backend/                    # Medusa, admin e extensoes
      src/
        modules/
          mercadopago/
          melhor-envio/
          facilwork/
        workflows/
        subscribers/
        api/
        scripts/
    storefront/                 # Next.js
  packages/
    shared/                     # Contratos e tipos compartilhados, se necessario
  infra/
    docker/
  docs/
    architecture.md
    runbook.md
    integrations.md
  .env.example
  README.md
  pnpm-workspace.yaml
```

### Ponto de partida

- Starter oficial: https://github.com/medusajs/dtc-starter
- Guia Next.js: https://docs.medusajs.com/resources/nextjs-starter
- Deploy: https://docs.medusajs.com/learn/deployment/general

O starter e seus requisitos evoluem. Consulte o README atual para instalar Node, gerenciador de pacotes e dependências compatíveis. Evite o starter standalone antigo, caso esteja depreciado.

## 4. Catálogo e modelo comercial

### Categorias iniciais

- Caixas para brigadeiros e doces
- Caixas para brownies e bombons
- Caixas para presentes
- Caixas para flores e cachepôs
- Embalagens com visor
- Páscoa, Natal, Dia das Mães e Dia dos Namorados
- Atacado
- Personalizadas (orçamento, após MVP ou formulário simples)

### Dimensões iniciais conhecidas (comprimento × largura × altura em cm)

8×8×3, 11×7×3, 15×12×4, 19×15×6, 30×5×5 (rosa + doces), 14×14×7. Confirmar ordem, dimensões internas/externas, pesos, cores, materiais e SKUs antes da publicação.

### Campos recomendados

| Campo | Observação |
|---|---|
| product_id / variant_id | IDs do Medusa |
| sku | Identificador estável compartilhado com FacilWork |
| barcode | EAN/GTIN quando houver |
| title / handle | Nome comercial e slug |
| category / collections | Navegação e campanhas |
| material / paper_weight_gsm | Papel cartão, kraft, gramatura |
| color / window_type | Cor e tipo de visor |
| assembled_dimensions_mm | L × C × A da embalagem montada, com convenção documentada |
| shipping_dimensions_mm / weight_g | Medidas e peso da embalagem efetivamente expedida |
| units_per_pack | Quantidade de caixas por pacote |
| min_order_qty / step_qty | Mínimo e múltiplo de compra |
| production_lead_time_days | Prazo de fabricação quando aplicável |
| inventory_item_id | Unidade de estoque vinculada |
| price | Valor em BRL |
| tax_code | Referência fiscal confirmada com contador/ERP |
| images / alt | Fotografias próprias e descrição |

Use atributos estruturados ou metadata conforme necessidade de consultas, filtros e validação. Não confie em campos arbitrários enviados pelo cliente.

### Quantidade e atacado

- Decidir se a unidade de estoque será caixa avulsa ou pacote. Recomendação inicial: caixa avulsa como unidade operacional; kits vendáveis consomem seu número de caixas via vínculo de inventário ou lógica equivalente validada.
- Evitar que kits de 10 e 100 unidades tenham estoques independentes se utilizarem as mesmas caixas.
- Exemplo de opções de pacote: 10, 25, 50, 100 e 500 unidades (ajustar por SKU).
- Preço progressivo via Price Lists / regras do Medusa quando suportado; se insuficiente, custom workflow de pricing.
- O servidor recalcula o preço, valida quantidade e garante a mesma regra no checkout. O frontend apenas apresenta a estimativa.
- Definir limites de atacado e política de descontos cumulativos.
- Separar custo de papel, visor, mão de obra, perdas, embalagem de expedição, taxas, tributos e margem no FacilWork.
- Importar inicialmente 20–50 SKUs de maior giro, ou outra quantidade validada pelo catálogo existente.

## 5. UX e páginas

Visual clean, responsivo e centrado nas fotos reais da Yespack. Usar logotipo, cores e tipografia reais após serem fornecidos. Não criar ofertas, preços ou avaliações fictícios em produção.

| Rota sugerida | Conteúdo |
|---|---|
| / | Hero, categorias, mais vendidos, atacado e diferenciais |
| /produtos | Catálogo, busca, filtros, ordenação |
| /categoria/[slug] | Categoria e SEO |
| /produto/[slug] | Fotos, especificações, pacote, preço, estoque, frete |
| /carrinho | Quantidades, desconto, estimativa de frete |
| /checkout | Dados, endereço, entrega, pagamento |
| /pedido/[referencia] | Confirmação e acompanhamento seguro |
| /conta | Acesso, pedidos e endereços |
| /atacado | Benefícios, condições e contato comercial |
| /personalizadas | Formulário de orçamento |
| /sobre | Fabricação própria, história e contato |
| /politicas/* | Privacidade, entregas, trocas e condições |

- Mobile-first, acessibilidade, contraste, navegação por teclado.
- SEO por categoria/produto, metadata, canonical, sitemap, robots e dados estruturados Product/Offer.
- Evitar indexação de checkout, contas e parâmetros de filtros redundantes.
- Fotos WebP/AVIF otimizadas e alt text.
- Exibir claramente se o preço é unitário ou por pacote, quantidade total, medidas, prazo de preparação e de transporte.
- Não disponibilizar informações de pedidos por ID público previsível; verificar autorização ou token seguro.

## 6. Pagamentos — Mercado Pago

Implementar um Payment Module Provider compatível com a versão instalada do Medusa.

### MVP

Preferir Checkout Pro hospedado pelo Mercado Pago se compatível com o fluxo escolhido, reduzindo a manipulação de dados de cartão; avaliar Checkout Transparente/Bricks posteriormente. Não armazenar PAN ou CVV.

- Criar a sessão/preferência pelo backend com referência única à compra.
- Configurar PIX, cartões e parcelamento conforme a conta brasileira. Boleto opcional.
- Usar valores calculados pelo servidor em BRL.
- Configurar idempotência e URLs de retorno.
- Verificar assinatura dos webhooks e consultar o pagamento via API antes de mudar o estado.
- A URL de retorno não é prova de pagamento.
- Processar eventos repetidos, fora de ordem, aprovação tardia, expiração, cancelamento e reembolso.
- Confirmar pedido para produção/expedição apenas após confirmação válida de pagamento.
- Testar em sandbox todos os estados.

Plugins comunitários podem servir de referência, mas revisar código, licença, versão, segurança, testes, reembolsos e suporte antes de instalar.

Documentação: https://www.mercadopago.com.br/developers/pt/docs

## 7. Frete — Melhor Envio

Implementar um fulfillment provider do Medusa (v2) com opções de frete fixas e calculadas.

- CEP de origem da fábrica: configurar em ambiente/admin.
- Normalizar CEP sem caracteres de formatação e validar endereço.
- Calcular volumes de expedição considerando caixas desmontadas, quantidade, peso, espessura, proteção e limites da transportadora.
- Cotar Correios e demais opções disponíveis no Melhor Envio.
- Apresentar preço, transportadora e prazo de transporte; somar prazo de produção quando necessário.
- Atualizar cotação quando endereço ou itens do carrinho mudarem.
- Cache curto por origem, destino, volumes e serviços; invalidar se as condições mudarem.
- Em falhas de API, não inventar preço nem oferecer frete grátis por acidente. Mostrar erro recuperável ou opção fixa previamente autorizada.
- Comprar etiqueta somente após pagamento aprovado e confirmação operacional; proteger contra compra duplicada.
- Guardar identificadores de envio, etiqueta e código de rastreio; sincronizar status pelos meios suportados.
- Manter tokens OAuth exclusivamente no backend, renová-los de forma segura e separar sandbox de produção.

API oficial: https://docs.melhorenvio.com.br/  
Medusa shipping options: https://docs.medusajs.com/resources/commerce-modules/fulfillment/shipping-option

## 8. FacilWork — integração e consistência

**Proposta:** FacilWork como fonte operacional principal de estoque, SKU, custo e produção. Medusa como fonte dos pedidos e pagamentos originados na loja, catálogo comercial e carrinho. Confirmar a propriedade de cada campo antes do desenvolvimento.

| Dados | Fonte principal proposta | Direção |
|---|---|---|
| SKU e unidade de estoque | FacilWork | ERP → Medusa |
| Saldo vendável | FacilWork | ERP → Medusa |
| Catálogo editorial / fotos | Medusa | Opcional ERP → Medusa |
| Preço da loja | Medusa | Opcional ERP → Medusa |
| Pedido do site | Medusa | Medusa → ERP |
| Pagamento | Provedor / Medusa | Medusa → ERP |
| Produção e expedição | FacilWork | ERP → Medusa |
| NF-e | FacilWork ou serviço fiscal | ERP → Medusa |

### Contratos propostos (não são endpoints existentes)

Definir conjuntamente com o código real do FacilWork. Não assumir que já existem.

- Evento `inventory.updated`: sku, available_quantity, version, occurred_at
- Evento `order.created`: external_order_id, itens, endereço, valores, status
- Evento `payment.updated`: external_order_id, provider_payment_id, status
- Evento `fulfillment.updated`: external_order_id, tracking_code, status
- Operação de reserva/liberação de estoque no ERP, se suportada.

### Requisitos de confiabilidade

- Identificadores externos únicos; deduplicação por event_id; HMAC/credenciais de serviço.
- Retentativas com backoff, dead-letter queue e auditoria.
- Jobs periódicos de reconciliação entre estoques/pedidos.
- Eventos fora de ordem não podem reverter estados mais novos.
- Reservas de checkout com expiração e validação de estoque para evitar overselling.
- Documentar comportamento quando o ERP está fora do ar; para SKUs compartilhados, preferir bloquear venda sem saldo confirmado em vez de vender estoque inexistente.
- Não manter duas fontes concorrentes de estoque. Caso o ERP ainda não suporte reserva, declarar a limitação e definir buffer/sincronização conservadora até a solução definitiva.
- Integrar NF-e, cancelamentos, devoluções e dados fiscais com o sistema responsável; validar regime e obrigações com contador.

## 9. Infraestrutura e segurança

### Desenvolvimento local

- Node LTS compatível com o Medusa/Next.js escolhidos.
- PostgreSQL e Redis em Docker Compose.
- Credenciais sandbox, seed fictício e banco de dados separado.
- Unidades de preço conforme a versão da API: testar representação de BRL e arredondamento, sem assumir centavos em todos os módulos.
- Configurar CORS restrito, cookies, secrets de sessão e JWT fortes.

### Produção

- VPS inicialmente ou serviços gerenciados; dimensionar por teste de carga.
- Separar Medusa server e worker conforme o guia oficial.
- PostgreSQL e Redis em rede privada, sem exposição ao público.
- HTTPS, firewall, permissões mínimas, containers não root quando possível.
- Restringir o Admin e exigir contas individuais; aplicar MFA/SSO ou camada de acesso adicional quando suportado.
- Armazenamento de arquivos S3-compatible com permissões adequadas.
- Backups automatizados, cópia externa criptografada e teste real de restauração.
- Monitorar latência, falhas de integrações, filas, CPU, disco e reconciliação de pedidos.
- CI/CD com lint, typecheck, testes, scan de dependências, migrations verificadas e rollback documentado.
- Proteger webhooks, limitar requisições, validar uploads, remover dados pessoais e segredos dos logs.
- Disponibilizar avisos de privacidade, políticas comerciais, dados do fornecedor e atendimento; revisar LGPD, CDC e Decreto 7.962/2013. Não presumir que produto personalizado elimina direitos do consumidor.

### Previsão inicial de custo (não cotação)

Infra de pequeno porte: estimativa indicativa de R$ 80–150/mês de VPS; domínio, armazenamento, backups, monitoramento e e-mails podem acrescentar custos. Medusa self-hosted não tem taxa de licença do core MIT. Mercado Pago cobra conforme contrato, Melhor Envio cobra os envios contratados. Confirmar os custos antes de produção.

## 10. Roadmap e critérios de aceite

Estimativa de cinco semanas, sujeita à disponibilidade do catálogo, APIs, homologação e horas de desenvolvimento.

### Fase 1 — Base técnica (semana 1)
- [ ] Criar repositório e registrar arquitetura.
- [ ] Instalar starter oficial Medusa + Next.js.
- [ ] Configurar Postgres, Redis, Docker e variáveis de ambiente.
- [ ] Seed Brasil, moeda BRL e canal de vendas.
- [ ] Admin funcional e storefront local.
- [ ] CI com lint e typecheck.
- **Aceite:** developer novo consegue iniciar a aplicação pelo README e acessar catálogo e admin.

### Fase 2 — Catálogo e UX (semana 2)
- [ ] Definir identidade visual e navegação.
- [ ] Importar catálogo real com dry-run, SKUs e imagens.
- [ ] Implementar filtros e busca.
- [ ] Modelar kits e preços progressivos.
- [ ] Implementar carrinho e checkout base.
- **Aceite:** cliente em celular encontra produto, escolhe quantidade, vê preço correto e adiciona ao carrinho sem ultrapassar regras.

### Fase 3 — Checkout e logística (semana 3)
- [ ] Mercado Pago em sandbox, integrar webhooks e estados.
- [ ] Melhor Envio sandbox e cálculo por volumes.
- [ ] Checkout visitante, CPF/CNPJ quando necessário e endereço brasileiro.
- [ ] E-mails, estados do pedido e rastreamento.
- **Aceite:** compra sandbox aprovada, rejeitada, repetida e reembolsada não duplica pedido, pagamento ou etiqueta; frete varia com CEP/volume.

### Fase 4 — FacilWork (semana 4)
- [ ] Confirmar contratos e mapeamento dos SKUs.
- [ ] Sincronização inicial e incremental de estoque.
- [ ] Exportar pedidos e eventos de pagamento.
- [ ] Reserva/liberação ou estratégia conservadora documentada.
- [ ] Atualizações de expedição e fiscal.
- [ ] Retentativas e reconciliação.
- **Aceite:** pedido aprovado chega uma única vez ao ERP; estoque e status reconciliam após falha simulada.

### Fase 5 — Lançamento (semana 5)
- [ ] Imagens definitivas, preços reais, dados empresariais.
- [ ] Testes E2E mobile e desktop, segurança e carga básica.
- [ ] SEO, sitemap, Google Merchant Center (após validação do feed/políticas).
- [ ] Políticas e emissão fiscal revisadas.
- [ ] Backups, restauração, monitoramento, rollout e rollback.
- [ ] Homologar credenciais live com autorização do responsável.
- **Aceite:** checklist de produção aprovado e pedido piloto real autorizado, rastreável do checkout à expedição.

## 11. Testes mínimos

| Cenário | Resultado esperado |
|---|---|
| Kit 100 vende 100 caixas | Estoque correto, sem saldo independente indevido |
| Preço enviado pelo browser é alterado | Servidor calcula preço verdadeiro |
| Estoque insuficiente | Checkout/reserva rejeitado com mensagem clara |
| Webhook repetido ou fora de ordem | Sem duplicação ou regressão de estado |
| PIX pendente ou expirado | Sem liberação de produção indevida |
| Pagamento aprovado | Pedido sincronizado e produção liberada uma vez |
| API de frete indisponível | Erro recuperável, sem preço inventado |
| Falha do ERP | Retentativa auditável e saldo protegido |
| Etiqueta já adquirida | Não comprar novamente |
| Usuário solicita pedido de outro cliente | Acesso negado |
| Backup restaurado | Dados e aplicação consistentes |

## 12. Decisões a confirmar

- Domínio oficial da Yespack e arquivos de marca.
- CNPJ e dados de atendimento a publicar; conta Mercado Pago autorizada.
- CEP de origem, política de entregas e embalagem de expedição.
- Catálogo exportável, SKUs, unidades por pacote e preços reais.
- Quantidades mínimas, política atacadista e descontos.
- APIs e credenciais sandbox do FacilWork.
- Sistema fiscal responsável por NF-e e devoluções.
- Hospedagem e orçamento de infraestrutura.

## 13. Próxima ação

Iniciar exclusivamente pela Fase 1.

1. Verificar o workspace e informar se já existe projeto.
2. Escolher a versão estável suportada do starter, conferindo requisitos oficiais.
3. Propor alterações de arquivos e dependências.
4. Configurar ambiente local e dados de teste.
5. Entregar o README com comandos reais de instalação, execução, migrations, seed e testes.
6. Validar a aplicação local antes de iniciar a construção do catálogo.

Não aguardar dados comerciais para criar a base técnica; usar exemplos explicitamente fictícios. Não conectar serviços reais ou publicar sem aprovação.
