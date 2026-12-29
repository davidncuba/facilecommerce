# MakeCub UK — Plano de negócio e especificação técnica

**Documento de projeto (PRD + arquitetura + roadmap)**  
**Versão:** 1.2 | **Data:** 29/12/2026  
**Mercado inicial:** Great Britain (England, Scotland e Wales)  
**Moeda:** GBP (£) | **Idioma da loja:** en-GB  
**Marca:** MakeCub | **Domínio principal:** makecub.com (registro em andamento)

> MakeCub é o nome escolhido pelo fundador, que está registrando makecub.com. A conclusão do registro, a disponibilidade de outras extensões e a ausência de conflitos de marca ainda precisam ser confirmadas. Preços, custos e metas deste documento são hipóteses de planejamento, não resultados de uma pesquisa de mercado. O projeto parte da Bambu Lab A1 e da experiência do David com Next.js, TypeScript, Python e Medusa na Yespack Brasil.

---

## 1. Visão do produto

Criar uma loja britânica de produtos feitos por impressão 3D, com duas linhas:

- **Personalizados:** o cliente configura o produto e ele é fabricado sob demanda.
- **Prontos (não personalizados):** modelos fixos da MakeCub, comprados direto, sem passar pelo editor.

As duas linhas usam o mesmo catálogo, carrinho e checkout, e podem estar no mesmo pedido.

Nos personalizados, em vez de enviar mensagens a um vendedor e aguardar um design, o consumidor configura o produto, vê seu próprio desenho em tempo real, aprova e compra pelo site.

**Proposta de valor:**

> You design it. We make it.

- Personalização visual sem conhecimento de CAD.
- Produtos prontos para quem quer comprar sem personalizar.
- Prévia 2D/3D antes do pagamento, nos personalizados.
- Preço calculado automaticamente.
- Fabricação local: personalizados sob encomenda; prontos em estoque ou sob encomenda.
- Catálogo B2C e ofertas especiais para clubes, eventos e empresas.
- Personalização reproduzível: o pedido personalizado contém a versão exata da configuração aprovada.
- Produção automatizável progressivamente, sem exigir uma farm desde o primeiro dia.

### O que NÃO é o projeto

- Marketplace de arquivos STL de terceiros.
- Serviço genérico que aceita qualquer modelo 3D para cotação.
- Software CAD completo equivalente a Fusion 360.
- Réplica de outro site de personalização.
- Integração automática com impressoras desde o MVP.
- Negócio de brinquedos, peças estruturais, produtos elétricos ativos ou artigos para contato alimentar sem avaliação específica.

### Objetivos

1. Publicar uma loja funcional em aproximadamente 8–12 semanas de desenvolvimento parcial, sujeito ao tempo disponível.
2. Validar demanda com 30–50 pedidos pagos e feedback real.
3. Conseguir gerar modelos de pelo menos três famílias de produtos a partir de parâmetros.
4. Reduzir trabalho manual de design e erros de personalização.
5. Crescer de uma impressora para múltiplas unidades somente quando a demanda e a margem justificarem.

---

## 2. Estratégia de mercado e marca

### Públicos prioritários

| Público | Necessidade | Produtos |
|---|---|---|
| Famílias e consumidores | Presentes únicos | Letras, chaveiros, placas |
| Quem quer comprar rápido | Produto bonito, sem precisar criar nada | Produtos prontos |
| Pequenos negócios | Divulgação e identidade | Chaveiros NFC, QR displays, placas |
| Clubes e organizadores | Premiação consistente e personalizada | Troféus, medalhas, brindes |
| Organização doméstica | Aproveitar espaço específico | Organizadores de gaveta |
| Empresas e eventos | Pedidos em quantidade | Chaveiros, identificação, premiação |

### Marca e identidade

**Nome escolhido:** MakeCub — curto, fácil de pronunciar em inglês e sem limitar o negócio à impressão 3D.

**Domínio principal:** makecub.com (registro em andamento, conforme informado pelo fundador). Confirmar registro e acesso administrativo antes de configurar DNS.

**Slogan principal sugerido:** You design it. We make it.

**Identidade visual sugerida (a validar com o fundador):**

- Logotipo tipográfico simples: `makecub.`; símbolo original opcional combinando um cubo com a inicial M.
- Azul-marinho `#252B45`, azul-lavanda `#B8CBFF` e fundo claro `#F7F8FC` como paleta inicial.
- Tom de voz britânico, amigável, direto e confiante.
- O nome deve funcionar para presentes, organização doméstica e pedidos B2B; não incluir "3D" no nome da marca.

**Domínios, DNS e canais sugeridos:**

| Endereço | Função |
|---|---|
| makecub.com | Loja pública Next.js |
| www.makecub.com | Redirecionamento para o domínio principal |
| api.makecub.com | API Medusa pública, com rotas administrativas protegidas |
| admin.makecub.com | Painel administrativo protegido por autenticação |
| staging.makecub.com | Ambiente de testes protegido, sem indexação pública |
| go.makecub.com | Futuro serviço de redirects NFC editáveis |
| hello@makecub.com | Contato e suporte |
| sales@makecub.com | Comercial B2B |

- Configurar DNS, HTTPS e redirects somente após concluir o registro; verificar registros SPF, DKIM e DMARC para e-mail.
- Não expor o worker Python CAD, Redis ou PostgreSQL diretamente à internet.
- Verificar disponibilidade de makecub.co.uk, nomes em redes sociais e eventuais conflitos de marca no UK IPO antes de investir em anúncios ou materiais impressos.
- Os subdomínios e e-mails acima são uma proposta de estrutura, não serviços já configurados.

- Estilo visual: moderno, acolhedor, premium acessível.
- Fundo claro, tipografia sem serifa, acento de cor vibrante; fotografias de produtos reais.
- Evitar estética de loja de filamentos: vender o resultado, não a tecnologia.
- Exemplos de CTAs nos personalizados: **Start designing**, **Create your own**, **Personalise now**. Nos prontos: **Add to basket**.
- Mensagem secundária: **Made to order in Great Britain**, apenas quando verdadeiro.
- Usar uma marca e operação separadas da Yespack Brasil, mas extrair código reutilizável em pacotes privados quando útil.

### Pesquisa antes do lançamento

- Comparar 15–25 listagens relevantes em Etsy UK, eBay UK e lojas especializadas para cada uma das três categorias iniciais de personalizados e para os produtos prontos em avaliação.
- Registrar preço, materiais, prazo, avaliações, opções de personalização e limitações.
- Entrevistar 5 pequenas empresas, 3 clubes esportivos e 5 consumidores.
- Criar lista de espera e oferecer amostras a clubes locais.
- Não usar logos de times, empresas ou personagens sem autorização.

---

## 3. Catálogo e especificação de produtos

Os preços abaixo são valores iniciais para testar, antes de calibrar custos, taxas, VAT, embalagem e mercado. Frete cobrado separadamente nesta hipótese.

O catálogo tem dois tipos de produto:

| | Personalizado | Pronto |
|---|---|---|
| Compra | Passa pelo editor e pela aprovação | Direto da página do produto |
| Opções | Texto, logo, medidas, cores | Só variantes fixas, como cor e tamanho |
| Fabricação | Sempre sob demanda | Em estoque ou sob demanda |
| Preço | Cotação calculada pela configuração | Preço fixo por variante |

Um mesmo modelo pode existir nas duas linhas (exemplo: letra decorativa sem nome e com nome), como produtos separados e ligados entre si.

### Personalizados

| Família | Exemplo | Preço inicial | Prioridade |
|---|---|---:|---|
| Name Keyrings | Chaveiro com nome | £4.99–£8.99 | P0 |
| NFC Logo Keyrings | Logo + link NFC | £9.99–£19.99 | P0 |
| Personalised Letters | Letra grande + nome | £14.99–£34.99 | P0 |
| NFC QR Stands | Display balcão | £14.99–£29.99 | P1 |
| Sports Trophies | Ginástica, futebol, jiu-jitsu | £12.99–£39.99 | P1 |
| Personalised Medals | Medalha com evento e logo | £3.99–£9.99 | P1 |
| Custom Drawer Organisers | Kit projetado pelo cliente | £29.99–£89.99+ | P2 |
| Name Plates | Mesa, porta, quarto | £9.99–£24.99 | P2 |

P0 = MVP; P1 = lançamento seguinte; P2 = expansão. A ordem não impede prototipar o editor de gavetas cedo.

### Prontos (não personalizados)

Prioridade P0: lançar com uma seleção pequena. A lista abaixo é uma sugestão a validar; os preços serão definidos depois de medir custo e pesquisar o mercado.

| Família | Exemplo |
|---|---|
| Chaveiros | Modelos com desenho próprio da MakeCub |
| Letras decorativas | Iniciais avulsas, sem nome |
| Decoração | Peças de mesa e parede com desenho próprio |
| Organização | Organizadores em tamanhos padrão |
| Troféus e medalhas | Modelos genéricos, sem nome ou logo |

**Regras:**

- Usar desenhos próprios ou com licença comercial comprovada.
- Cada modelo tem arquivo de fabricação fixo, testado e aprovado antes de entrar na loja.
- Cor e tamanho são variantes do catálogo, com SKU e preço próprios.
- Definir por variante se há estoque ou se é feito sob demanda, e mostrar o prazo certo de cada caso.
- As restrições de brinquedos, contato alimentar e segurança valem também para os prontos.

### 3.1 Chaveiros com nome

**Opções:** texto, fonte licenciada, forma (letras conectadas, placa arredondada, oval), largura/espessura dentro de limites testados, cor de base e de texto, argola, NFC opcional.

**Regras iniciais:**

- Oferecer inicialmente 3–5 fontes testadas e 6–10 cores disponíveis.
- Não aceitar combinações que gerem ilhas soltas, traços frágeis ou furo insuficiente.
- Verificar comprimento real do texto após aplicação da fonte, não apenas quantidade de caracteres.
- Fazer modelagem com contorno, base contínua quando necessário e arredondamento.
- Fornecer uma sublinha opcional futuramente (telefone comercial, @instagram).

**Resultado:** imagem de aprovação, mesh de preview em GLB, STL ou 3MF de fabricação, manifesto de cores, custo e instruções de montagem.

### 3.2 Chaveiros NFC com logotipo

**Opções:** upload SVG, PNG ou JPEG; forma; texto adicional; cor; tamanho; NFC; destino (website, Instagram, página de contato, card digital).

**Fluxo:**

1. Upload.
2. Remoção/ajuste simples de fundo pelo usuário; vetorização assistida quando aplicável.
3. Identificação de regiões de cor e simplificação visual.
4. Cliente confirma a paleta e o desenho resultante.
5. Sistema cria base, relevo e alojamento de tag conforme hardware comprado e validado.
6. Exibe preview; exige aprovação adicional se a conversão do logo for muito diferente.
7. Após impressão, instalar e programar a tag; testar leitura com dispositivos compatíveis.
8. Conferir se URL codificada corresponde ao pedido.

**Estratégia NFC:**

- MVP: gravar URL HTTPS diretamente em tag compatível. Não prometer funcionamento universal; validar materiais e posição com testes reais.
- Não gravar dados pessoais sensíveis. Evitar ficheiros executáveis, esquemas não permitidos e links maliciosos.
- Opção futura: redirect administrável em domínio próprio, com slug aleatório, autenticação, rate limit e possibilidade de mudar destino sem regravar.
- Não vender assinatura obrigatória no MVP. Uma página digital editável poderá ser upsell no futuro.
- Separar status físicos (instalado/testado) e dados digitais de programação.

### 3.3 Letras decorativas

Exemplo: letra L grande com Lorena em relevo sobre ela.

**Opções:** inicial, nome, fonte principal, fonte secundária, altura, profundidade, cores, estilo (de mesa, base estável, parede somente após validação de fixação).

- Usar fontes com licença comercial e modelos próprios.
- Prototipar tamanhos de 100, 150 e 200 mm; validar áreas de impressão, margens de aderência e estabilidade antes de publicar.
- Para letras grandes, oferecer peças segmentadas apenas após testar emendas.
- Garantir suporte físico do nome e de partes finas; oferecer base sólida se necessário.
- Exibir dimensões reais, aprovar posicionamento e aviso sobre diferenças entre cor de tela e filamento.

### 3.4 Troféus e medalhas esportivas

**Templates próprios:** ginástica, futebol, jiu-jitsu, corrida, dança, natação e genérico (estrela, coluna moderna, escudo abstrato).

**Configuração:** modalidade, modelo, logo do evento, nome do clube, título, categoria, posição, data, tamanho, cores, base, quantidade.

**Modo B2B:**

- Pedido em lote, CSV com participantes e posições (opcional).
- Prévia de um modelo-mestre, seguida de revisão de nomes individuais.
- Validação linha por linha antes de cotar: campos ausentes, duplicatas e texto que não cabe.
- Desconto calculado por faixas e capacidade, nunca aplicado sem verificar margem.
- Prazo por data do evento, incluindo tempo de produção e transporte.
- Cotação manual acima de limite de volume ou para designs fora do padrão.

A premiação pode ser vendida a clubes de ginástica como os que David já conhece, academias de BJJ, torneios de futebol e escolas. Não pressupor contrato ou autorização de nenhuma organização.

### 3.5 Organizador de gaveta — configurador avançado

**Entradas:** largura interna, profundidade, altura útil e eventuais obstáculos, todos em mm. Instruções de medição com imagem e tolerância explícita. Usar a menor medida relevante quando a gaveta for irregular.

**Editor:**

- Planta superior em escala real e grade ajustável com snap.
- Biblioteca de caixas: quadrada, retangular, divisória longa, multi-compartimento, para canetas, joias e maquiagem.
- Drag and drop, rotação de 90°, duplicar, excluir, editar altura, desfazer/refazer, teclado e controles alternativos no mobile.
- Exibir partes vazias, conflitos, dimensões, altura máxima e preço.
- Edição de altura por recipiente; base modular opcional.
- Gerar lista de peças, preview 3D e etiquetas de posicionamento.

**Algoritmo MVP do configurador:**

1. Normalizar dimensões em mm.
2. Subtrair folga perimetral testada (parâmetro de template).
3. Representar cada módulo em coordenadas {x, y, width, depth, height}.
4. Aplicar snap e rotação; validar contenção e colisão por caixas delimitadoras alinhadas aos eixos.
5. Validar altura útil, dimensões mínimas, paredes, tolerâncias e perímetro.
6. Validar cada peça em relação ao perfil de impressora e espaço de brim.
7. Prever volume e quantidade de material; calcular preço de fabricação.
8. Revalidar no servidor e gerar cada recipiente separadamente.
9. Se não couber na mesa de impressão, bloquear ou sugerir divisão em módulos testados.

Não usar capacidade nominal da mesa como limite universal: considerar orientação, clips, margens e perfil real. Não aceitar dimensões livres sem verificar custo e fabricabilidade.

**Expansão:** preenchimento automático com heurística de empacotamento retangular, presets por ambiente, layouts salvos e módulos sob medida. Não precisa de IA para o primeiro editor.

---

## 4. Experiência do cliente e design

### Jornada

**Personalizado:**

```mermaid
flowchart LR
 A[Home ou campanha] --> B[Selecionar template]
 B --> C[Personalizar online]
 C --> D[Validar e atualizar preview]
 D --> E[Cotar e aprovar]
 E --> F[Adicionar ao carrinho]
 F --> G[Checkout]
 G --> H[Confirmar pagamento]
 H --> I[Produção e qualidade]
 I --> J[Despacho e tracking]
```

**Pronto:** catálogo -> página do produto -> escolher cor/tamanho -> carrinho -> checkout -> separar do estoque ou produzir -> despacho e tracking.

### Mapa do site

| Página | URL sugerida | Conteúdo |
|---|---|---|
| Home | / | Categorias, trabalho real, como funciona |
| All products | /products | Catálogo e filtros, incluindo "Personalised" e "Ready-made" |
| Prontos | /collections/ready-made | Produtos sem personalização |
| Categorias | /collections/[handle] | Produtos por público |
| Produto | /products/[handle] | Fotos, detalhe; início do editor ou compra direta |
| Configurador | /design/[template] | Editor e preço |
| Drawer planner | /drawer-planner | Editor dedicado |
| Empresas | /business | NFC, pedidos em volume |
| Clubes | /sports-awards | Troféus, medalhas e cotação |
| Carrinho e checkout | /cart, /checkout | Configuração e total |
| Conta | /account | Pedidos, designs salvos |
| Tracking | /track/[token] | Status autorizado |
| FAQ | /help | Prazo, materiais, NFC, medidas |
| Políticas | /policies/[slug] | Termos, privacidade, entrega, devolução |

### Página de produto

**Produto pronto:** fotos reais, opções de cor/tamanho, preço, disponibilidade, prazo e botão de compra direta. Não carrega editor nem pede aprovação. Quando houver versão personalizável, mostrar um link para ela.

**Produto personalizado:**

- Desktop: preview grande à esquerda, opções e preço à direita.
- Mobile: preview fixo ou compacto no topo, etapas curtas, botão de carrinho acessível.
- Mostrar preço e prazo condicionados às opções; erro de fabricação deve explicar como corrigir.
- Ferramenta 3D carregar sob demanda, com fallback 2D.
- Não bloquear compra por demora do render pesado: exibir estado de geração, permitir retomar.
- Preview tem função de aprovação, não substitui análise de fabricabilidade.

### Checkout

- Permitir guest checkout.
- Aceitar prontos e personalizados no mesmo pedido, com o prazo de cada item e o prazo do envio conjunto.
- Nos personalizados, exibir imagem aprovada, nome digitado, cores, dimensões, quantidade e NFC. Nos prontos, foto, variante e quantidade.
- Nos personalizados, confirmar explicitamente os textos, medidas e desenho, sem eliminar direitos legais.
- Recalcular preço e prazo no servidor.
- Invalidar aprovação e cotação quando o design mudar.
- Não autorizar fabricação sem pagamento confirmado e validação técnica.
- Agrupar opções avançadas sem transformar cada nome ou logo em variante de catálogo.

---

## 5. Arquitetura técnica recomendada

### Stack

| Camada | Tecnologia |
|---|---|
| Storefront | Next.js, React, TypeScript, Tailwind |
| Commerce | Medusa v2, PostgreSQL |
| Editor 3D | Three.js e React Three Fiber |
| Editor 2D | Konva.js / React Konva; SVG onde mais simples |
| Estado do design | Zustand ou reducer + Zod |
| Motor CAD | Python, FastAPI, CadQuery; OpenSCAD como alternativa por template |
| Geometria/mesh | Trimesh e ferramentas adequadas para validar e exportar |
| Jobs | Redis e Celery para Python; workflow/event bus Medusa para commerce |
| Storage | S3-compatible com URLs privadas assinadas |
| Pagamentos | Stripe pelo provider Medusa compatível |
| E-mail | Resend ou SES, conforme custo e requisitos |
| Infra | Docker, CI/CD, staging e produção separados |
| Testes | Vitest, Playwright, pytest |
| Monitoramento | logs estruturados, Sentry ou equivalente, métricas de jobs |

Pin versões testadas no lockfile; não usar dependências latest sem revisão. Confirmar SDKs e APIs nos docs da versão instalada. A estratégia Medusa usa módulos personalizados e metadata de line items, padrão descrito na [receita oficial de produtos personalizados](https://docs.medusajs.com/resources/recipes/personalized-products).

### Arquitetura

```mermaid
flowchart TD
 U[Browser / Next.js] --> M[Medusa API]
 U --> S[Upload direto autorizado]
 S --> O[Object storage privado]
 M --> DB[(PostgreSQL)]
 M --> W[Custom workflows]
 W --> Q[Redis / jobs]
 Q --> P[Worker CAD Python]
 P --> O
 P --> R[Resultados e métricas CAD]
 R --> M
 M --> ST[Stripe]
 ST -->|Webhook validado| M
 M --> ADM[Admin de produção]
 ADM --> SL[Slicer aprovado]
 SL --> PR[Bambu A1 ou farm]
 ADM --> SH[Carrier / tracking]
```

### Decisões arquiteturais

- Medusa é fonte de verdade para catálogo, preços base, clientes, carrinhos, pagamentos, pedidos, fulfillment e inventário comercial.
- Módulo Design/Customization possui parâmetros, templates, versões e cotações.
- Python recebe JSON normalizado, não dados arbitrários executáveis nem acesso ao banco principal.
- Worker CAD é assíncrono. Preview rápido é calculado no navegador ou por ativos leves; geometria final gerada no worker.
- Redis não é fonte de verdade: jobs persistem no banco; retry com idempotência e recuperação de falhas.
- Mesh web GLB não é automaticamente arquivo pronto para fabricação.
- Usar o mesmo contrato de parâmetros em todas as camadas, com testes de equivalência entre preview e produção.
- Não criar variante Medusa por nome ou logo; variante comercial representa template/material/opção base e configuração separada representa personalização.
- Produto pronto é um produto Medusa comum, com variantes, preço e estoque nativos. Não cria Design, Snapshot nem Quote. Um campo no produto indica o tipo (personalizado ou pronto).
- Usar instalações e bancos separados para Brasil e UK. Extrair componentes genéricos para reutilização; não compartilhar clientes, VAT, moedas, estoque ou pedidos entre empresas.

### Repositório sugerido

```text
makecub-uk/
  apps/
    storefront/                # Next.js + configuradores
    commerce/                  # Medusa backend e admin
      src/
        modules/
          design/
          pricing/
          production/
        api/
          store/
          admin/
        workflows/
        subscribers/
        jobs/
        admin/
  services/
    geometry/
      app/
        api/
        generators/
          keyrings/
          letters/
          trophies/
          drawers/
        validation/
        export/
        workers/
      tests/
  packages/
    design-contracts/          # JSON Schema / tipos TS
    configurator-core/        # regras, state, undo/redo
    ui/
    pricing-utils/
  fixtures/                   # design samples e golden files
  infra/
    docker/
    compose.yaml
  docs/
    adr/
    manufacturing/
  .github/workflows/
  README.md
  .env.example
```

As rotas e nomes são propostas deste projeto, não endpoints nativos garantidos da plataforma. Cli e migrações devem seguir docs da versão fixada.

---

## 6. Modelo de dados

### Entidades customizadas

| Entidade | Dados essenciais |
|---|---|
| DesignTemplate | id, handle, type, product/variant link, active, schema, current_version |
| TemplateVersion | id, template_id, version, schema, generator_ref, rules, defaults |
| Design | id, customer_id ou guest_token hash, template_version_id, status, params, revision |
| DesignSnapshot | id, normalized_params, asset_ids, hash, preview_id, approved_at, immutable_version |
| DesignAsset | id, owner, storage_key, mime, size, hash, scan_status |
| Quote | id, snapshot_hash, currency, subtotal_pence, price_rule_version, expires_at, breakdown |
| OrderDesign | order_line_id, snapshot_id, quote_id, approval_state |
| GeometryArtifact | design_snapshot_id, generator_version, type, key, sha256, metrics |
| ProductionJob | order_line_id, batch_id, status, priority, estimated_minutes, qty, attempts |
| Material | sku, colour, class, vendor, cost_per_kg, on_hand_g, profile |
| MaterialLot | material_id, lot, acquired_at, quantity_g |
| Printer | id, model, profile_version, status, supported_materials |
| PrintBatch | id, printer_id, slice_profile, jobs, gcode_ref, estimated/actual metrics |
| QualityCheck | job_id, result, inspector, measured_at, notes, photos |
| NFCRecord | order_line/job_id, tag_profile, destination_url, programmed_at, tested_at |

IDs opacos; constraints de integridade e índices para filas e lookup de snapshots. Dinheiro em pence inteiros; dimensões em mm e massas em gramas. Não guardar URLs assinadas temporárias como identidade do arquivo.

DesignTemplate, Design, DesignSnapshot, Quote e OrderDesign valem só para personalizados. Para os prontos, cada variante aponta para um arquivo de fabricação aprovado e versionado; ProductionJob é criado apenas quando for preciso produzir a peça, e registra qual versão desse arquivo foi usada.

### Exemplo de design

```json
{
  "schemaVersion": 1,
  "template": "letter-name-v1",
  "revision": 3,
  "parameters": {
    "initial": "L",
    "name": "Lorena",
    "heightMm": 150,
    "depthMm": 12,
    "baseColourSku": "PLA-PASTEL-PINK",
    "textColourSku": "PLA-WHITE",
    "primaryFont": "font-01",
    "secondaryFont": "font-02",
    "mount": "freestanding"
  },
  "assets": [],
  "quantity": 1
}
```

Gavetas usam um objeto drawer e array modules com dimensões/posições. NFC usa objeto nfc (enabled, destination, tagProfile) e logoAssetId. Validar campos conforme template, truncamento proibido sem confirmação e normalização determinística.

### Versionamento

- Aprovação fixa hash do design, versão dos assets, template, generator e regras.
- Parâmetros alterados geram nova revisão; pedidos pagos preservam snapshot original.
- Reimpressão usa artefato aprovado ou regenera exatamente com versão pinada.
- Cart metadata contém IDs e resumo seguro; dados grandes ficam em entidades/Storage.
- Nunca confiar em metadata do cliente para definir preço, status, titularidade ou confirmar pagamento.

---

## 7. APIs e workflows

### Contratos propostos

| Método | Rota | Resultado |
|---|---|---|
| GET | /store/design-templates/:handle | schema, defaults, opções e versão |
| POST | /store/designs | novo draft, owner/session vinculados |
| PATCH | /store/designs/:id | nova revisão validada |
| POST | /store/design-assets/upload | upload autorizado com limites |
| POST | /store/designs/:id/preview | job/cache de preview |
| GET | /store/designs/:id/preview | status e URL curta |
| POST | /store/designs/:id/approve | snapshot imutável |
| POST | /store/designs/:id/quote | preço e prazo aprováveis |
| POST | /store/carts/:id/design-items | add item via workflow customizado |
| GET | /store/designs/:id | draft autorizado |
| GET | /admin/production-jobs | fila e filtros |
| POST | /admin/production-jobs/:id/review | aceitar ou bloquear |
| POST | /admin/print-batches | planejar lote |
| POST | /admin/production-jobs/:id/qc | registrar qualidade |
| POST | /admin/production-jobs/:id/reprint | reimpressão com motivo |

Rotas internas do CAD protegidas por credencial de serviço; callbacks verificados e idempotentes. Clientes nunca têm permissão para usar endpoints admin.

### Workflow de compra

**Prontos:** usar o fluxo padrão de carrinho e pedido do Medusa. Após o pagamento confirmado, baixar o estoque; se a variante for sob demanda, criar o job de produção com o arquivo fixo, sem passar pelo CAD. Conferir qualidade e embalar antes do despacho.

**Personalizados:**

1. Verificar posse da sessão/design/cart.
2. Verificar revisão, aprovação, hash, opção de material e estoque/capacidade.
3. Validar cotação não expirada; recalcular conforme política de preço.
4. Criar line item com referência do snapshot. Distinguir dois designs com mesmo produto.
5. No checkout revalidar todos os itens, quantidades, taxas e preços.
6. Após evento confiável de pagamento/ordem, criar registro de produção idempotente por line item.
7. Enfileirar CAD final; guardar métricas e artefatos.
8. Se aprovação técnica falhar, bloquear produção; operador oferece ajuste ou solução comercial.
9. Fulfillment somente após QC e embalagem.

**Confiabilidade:** chave de idempotência por ação, unique constraint por job, retries exponenciais limitados, dead-letter/estado failed, auditoria, reconciliação Stripe, expiradores de cotação. Não processar produção com base em redirect do browser.

---

## 8. Motor de personalização e fabricação digital

### Pipeline

```text
JSON normalizado + template versionado + assets aprovados
  -> validação de limites e direitos de processamento
  -> transformação de texto/logo em geometria vetorial
  -> operações de extrusão, união e subtração
  -> cores/partes físicas e alojamento NFC (quando necessário)
  -> validação de mesh
  -> geração de GLB (preview) e STL/3MF (fabricação)
  -> manifesto de dimensões, partes, cores, volumes e versão
  -> aprovação técnica
  -> slicing em perfil testado
  -> produção
```

### Engine

Implementar interface comum `generate(params, assets, profile) -> GeometryResult`, com geradores independentes. Gerador determinístico, sem acesso web, sem executar script do upload. Timeouts, limite de memória/CPU, tamanho de mesh e isolamento de processo.

- Vetores: converter textos em paths usando fonte licenciada e versão/hash.
- SVG: sanitizar, eliminar scripts, referências externas, fontes remotas e XML inseguro; aceitar subset conhecido. Imagens raster: limitar dimensões e decodificar com bibliotecas seguras.
- Logo raster: quantização/vetorização sujeita a validação de similaridade; casos ruins vão para revisão manual.
- Texto: medir contorno real, tratar caracteres suportados, conferir conectividade e sobreposição.
- Mesh: finito, manifold/watertight quando aplicável, volume positivo, sem componentes soltos não pretendidos, orientação e dimensões corretas.
- Validar espessura mínima, folga, raio de cantos, tamanho de base e outros limites por template, com valores aprovados por testes físicos.
- STL é geometry-only: guardar unidades e mapa de cores no manifesto. Para multicolor, exportar peças separadas ou 3MF compatível com o slicer testado; não presumir compatibilidade automática dos perfis.
- Preferir geometrias leves durante edição; cache por hash de parâmetros normalizados e versão do gerador.

### Preview rápido vs final

- Editor cliente atualiza texto, cores e formas simples imediatamente (debounce para cálculos).
- Geometria complexa gerada em background como GLB.
- Após debounce, cotação e validação do servidor substituem estimativa local.
- Preview final deve corresponder à peça fabricada dentro de tolerâncias documentadas.
- Em telas pequenas, fallback de imagem renderizada com dimensões.

### Slicer e operação Bambu

MVP: exportar arquivo/manifesto -> abrir no Bambu Studio ou slicer aprovado -> conferir dimensões, cores, suporte, aderência e tempo -> operador envia a impressão.

Depois: estudar geração de lotes e slicing automatizado com interfaces documentadas e licença compatível. Não depender de API não oficial da impressora para uma operação crítica; manter fallback manual. Nunca enviar G-code arbitrário de cliente à impressora.

---

## 9. Precificação e margem

### Regra de negócio

Preço não deve ser baseado somente no peso do PLA. Incluir:

- Material da peça, suporte, purge, falhas e perdas esperadas.
- Tempo de máquina (depreciação, manutenção, energia).
- Tempo humano (preparação, NFC, QC, embalagem).
- Componentes (tag, argola, fita, base).
- Embalagem, taxas de pagamento e marketplace, frete subsidiado.
- Reserva de retrabalho.
- Margem de contribuição e preço mínimo do template.

**Fórmula de referência:** se custos variáveis absolutos são C, taxa proporcional de pagamento é f, margem de contribuição desejada é m, preço líquido de VAT alvo é P = C / (1 - f - m), desde que denominador positivo. A taxa deve usar a base real cobrada pelo processador; em VAT, recalcular sobre o preço bruto quando aplicável. Somar a taxa fixa a C. Arredondar em pence; desconto nunca pode reduzir abaixo do piso calculado.

### Exemplo ilustrativo: chaveiro NFC vendido por £12.99

| Custo variável | Hipótese |
|---|---:|
| PLA e desperdício | £0.55 |
| Tag + argola | £0.70 |
| 35 min de máquina (a £1.20/h) | £0.70 |
| 4 min de trabalho (a £15/h) | £1.00 |
| Embalagem | £0.45 |
| Reserva reimpressão | £0.30 |
| Taxa simulada de processamento (3% + £0.25) | £0.64 |
| Total | £4.34 |
| Contribuição antes de fixos, marketing e impostos | £8.65 |

Hipótese de negócio não registrado para VAT, frete totalmente cobrado à parte, taxas inventadas para modelar sensibilidade e mão de obra do próprio operador imputada como custo. Não é uma cotação real da Stripe. Se VAT se aplicar, usar receita líquida e tratamento correto de VAT de insumos. Mensurar tempos reais de pelo menos 10 impressões por SKU.

### Engine de preço

- Produto pronto: preço fixo por variante, definido pela mesma conta de custo e margem. Os itens seguintes tratam dos personalizados, exceto as faixas por quantidade.
- Desconto por quantidade vale só para itens idênticos. Nomes ou desenhos diferentes não se somam: 25 chaveiros com 25 nomes pagam o preço unitário. Nos prontos, idêntico significa a mesma variante.
- Base template + material + tamanho + complexidade + NFC + opções + quantidade.
- Cotação sempre server-side e versionada.
- MVP usa tabela de tamanhos e custos medidos, não precisa rodar slicer em cada tecla.
- Para gavetas: soma de peças, volume estimado, tempo previsto, embalagem e margem; posterior calibração por dados do slicer.
- Pedido personalizado fora de parâmetros conhecidos: manual quote.
- Usar faixas B2B apenas com custo e prazo verificados.
- Prazo estima fila mais produção, acabamento, buffers e transporte; tratar data de evento.

---

## 10. Operação, estoque e farm

### Estados de produção

```text
paid -> queued -> generating -> awaiting_review -> ready_to_slice
-> sliced -> printing -> finishing -> quality_check -> packed -> dispatched

Alternativas: needs_customer_action | on_hold | failed | cancelled | reprint_required
```

Não misturar status de produção com status financeiro do pedido. Um pedido pode conter múltiplos jobs. Produto pronto em estoque não gera job: vai direto para conferência e embalagem. Produto pronto sob demanda começa em `ready_to_slice`, ou em `sliced` se já houver fatiamento aprovado.

### Painel de produção

- Identificador de ordem e thumbnail do design.
- Cores, filamento, quantidade, arquivo, versão, QR interno do job.
- Tempo estimado/real, massa estimada/real, printer e lote.
- Filtros: urgência, prazo, material, cor, status, categoria.
- Alocar e agrupar por paleta e perfil compatíveis para reduzir troca de filamentos.
- Operador pode bloquear e registrar falha, QC, reimpressão, rastreio.
- Histórico de produção e custo real por família.

### Qualidade

- Confirmar nome, logo, cores, medidas, quantidade e acabamento.
- Testar integridade do chaveiro e estabilidade da letra/troféu.
- NFC: testar destino e leitura antes de embalar.
- Gavetas: medir peças e confirmar tolerâncias.
- Identificar lote/material, operador, perfil e data.
- Não prometer resistência ao calor, contato alimentar, propriedades estruturais ou segurança infantil sem ensaios e conformidade apropriados.

### Capacidade (exemplo, não previsão)

Uma máquina × 18 horas disponíveis/dia × 70% de utilização produtiva = 12,6 horas úteis/dia. Se um pedido médio consome 1,5 horas de máquina, cerca de 8,4 pedidos/dia em regime estável, antes de outros gargalos. Com 22 dias ativos, aproximadamente 184 pedidos/mês. Em £22 por pedido: aproximadamente £4.048/mês em vendas pela capacidade teórica arredondada. Lotes e mix de produtos podem mudar muito o resultado.

Para £10.000/mês com ticket de £22, são cerca de 455 pedidos/mês, ou 21 por dia em 22 dias. Com 1,5h por pedido, 683h úteis/mês; cada impressora fornece 277h nessa hipótese. Seriam necessárias aproximadamente 3 máquinas, desde que haja demanda, materiais, tempo humano e espaço. Não comprar as três de imediato; medir utilização e backlog por semanas.

### Estoque e segurança

- Produtos prontos: estoque por variante, com reserva no pedido e ponto de reposição. Começar com lotes pequenos e repor conforme a venda.
- Produzir para estoque nas horas livres da impressora, sem atrasar os pedidos personalizados.
- Consumíveis por SKU e lote: filamentos, tags, argolas, fitas, caixas.
- Registrar consumo, perdas, mínimo, ponto de reposição e estoque reservado.
- Começar com paleta reduzida; PLA para decoração quando adequado, PETG quando aprovado para uso específico.
- Avaliar ventilação, ruído, instalação elétrica, proteção contra incêndio e condições de uso do equipamento conforme orientações do fabricante; operar em condições supervisionadas apropriadas.
- Conferir fornecedores, equipamentos e seguros antes de ampliar.

---

## 11. Lançamento comercial e canais

### Aquisição

- Site próprio é canal principal e porta de entrada para o configurador.
- Etsy/eBay/TikTok Shop como canais de descoberta com produtos prontos ou de configuração simples, respeitando regras de cada marketplace.
- Conteúdo: vídeo do nome digitado virando peça, leitura NFC, time-lapse de fabricação, gaveta antes/depois.
- SEO: páginas úteis e distintas (personalised name keyrings UK, NFC business keyrings, personalised gymnastics trophies, custom drawer organisers).
- Google Merchant Center para produtos elegíveis; informação de preço e prazo consistente.
- B2B: amostras, contato direto com restaurantes, barbearias, academias, clubes esportivos, escolas e pequenas empresas.
- Não lançar campanhas com dezenas de templates antes de dominar a fabricação dos básicos.

### Ofertas iniciais

- Multi-buy de chaveiros (desconto validado pela margem).
- Letra + chaveiro em combo.
- Produto pronto como complemento de um personalizado no carrinho.
- Kit empresarial NFC por 10/25 unidades.
- Pacote de prêmio para clube, com consulta por volume e data.
- Gift packaging opcional, depois de verificar custo.

### Hipóteses financeiras

| Cenário | Pedidos/mês | Ticket médio | Receita bruta mensal | Contribuição a 50%* |
|---|---:|---:|---:|---:|
| Validação | 50 | £18 | £900 | £450 |
| Tração | 150 | £22 | £3.300 | £1.650 |
| Crescimento | 300 | £24 | £7.200 | £3.600 |
| Meta | 455 | £22 | £10.010 | £5.005 |

*Simulações sem VAT, com margem variável hipotética de 50% após custos variáveis e antes de fixos, publicidade, tributação e recuperação do investimento. Não são projeções garantidas. Não demonstram capacidade disponível nem evidência de demanda.*

### Orçamento inicial incremental (estimativa)

| Item | Faixa para planejamento |
|---|---:|
| Filamentos e consumíveis adicionais | £100–£200 |
| Tags NFC e argolas | £35–£100 |
| Embalagens e etiquetas | £40–£100 |
| Ferramentas, amostras e QC | £40–£100 |
| Infra/domínio nos primeiros meses | £40–£150 |
| Testes de marketing | £100–£250 |
| Total de teste | £355–£900 |

Não inclui impressora A1 já adquirida, seguros, avaliação regulatória, contabilidade, frete e trabalho de desenvolvimento. Confirmar os valores reais e reservar caixa para devoluções e reimpressão.

---

## 12. UK: checklist de conformidade e segurança

Lançamento inicial limitado à Great Britain, evitando adicionar Northern Ireland e vendas internacionais antes de revisar condições próprias. Este é um checklist de projeto, não aconselhamento jurídico/fiscal individual.

- [ ] Escolher estrutura (sole trader ou limited company) e confirmar obrigações com HMRC/contador.
- [ ] Verificar autorização para operação doméstica, seguro residencial/comercial e eventual product liability insurance.
- [ ] Monitorar taxable turnover: segundo GOV.UK consultado em 29/12/2026, VAT normalmente é obrigatório ao ultrapassar £90.000 de turnover tributável em 12 meses ou prever ultrapassá-lo nos próximos 30 dias, conforme regras aplicáveis. Não tratar vendas de marcas diferentes como automaticamente independentes para fins fiscais.
- [ ] Informar identidade comercial, contato, preço total, entrega, prazo, etapas de compra e confirmação em formato salvável.
- [ ] Política de cancelamento: produtos feitos especificamente para o cliente podem estar fora do direito de desistência por mudança de ideia; isso não elimina direitos por defeito, divergência da descrição ou outros direitos legais. Não aplicar exceção a todo produto automaticamente. Produtos prontos vendidos online seguem, em regra, o direito de desistência de 14 dias após o recebimento, mesmo quando feitos sob demanda; escolher cor ou tamanho de uma lista padrão não os torna personalizados. Mostrar a regra de cada item e reservar caixa para essas devoluções.
- [ ] Documentar avaliação de risco por família, materiais, instruções, rotulagem, rastreabilidade, QC, incidentes e procedimento de recall. Confirmar requisitos específicos, inclusive para NFC, antes de comercializar; não presumir isenção de marcações.
- [ ] Evitar inicialmente artigos destinados a crianças como brinquedos, contato direto com alimentos e itens de uso crítico sem avaliação apropriada. Produtos decorativos com nomes podem ainda apresentar risco de partes pequenas; avaliar uso previsível e instruções adequadas.
- [ ] Política de privacidade UK GDPR, consentimento de cookies não essenciais quando exigido, retenção de logos, fotos e nomes, direitos de titulares e segurança de dados.
- [ ] Obter licença para fontes comerciais e templates; cliente confirma que possui direitos sobre logos/textos; manter canal de denúncia e processo de remoção.
- [ ] Acessibilidade: teclado, labels, contraste, feedback não baseado apenas na cor, alternativa ao drag and drop e ao 3D.
- [ ] Termos claros quanto às tolerâncias, material, acabamento, correção de designs, data de produção e política B2B.

### Fontes oficiais consultadas

- [GOV.UK — VAT registration](https://www.gov.uk/register-for-vat)
- [GOV.UK — VAT thresholds](https://www.gov.uk/how-vat-works/vat-thresholds)
- [GOV.UK — Returns and refunds](https://www.gov.uk/accepting-returns-and-giving-refunds)
- [GOV.UK — Online selling](https://www.gov.uk/online-and-distance-selling-for-businesses/online-selling)
- [GOV.UK — Product safety advice for businesses](https://www.gov.uk/guidance/product-safety-advice-for-businesses)
- [GOV.UK — Running a business from home](https://www.gov.uk/run-business-from-home)
- [ICO — Privacy notices](https://ico.org.uk/for-organisations/advice-for-small-organisations/privacy-notices-and-cookies/how-to-write-a-privacy-notice-and-what-goes-in-it/)
- [Medusa — Personalized products recipe](https://docs.medusajs.com/resources/recipes/personalized-products)
- [Medusa — Modules](https://docs.medusajs.com/learn/fundamentals/modules)

Reconfirmar orientações, taxas, requisitos e obrigações antes do lançamento.

---

## 13. Segurança, privacidade e infraestrutura

- Autenticação Medusa para conta e sessão guest isolada; RBAC para admin e operador.
- Verificar ownership em todos os designs/assets; IDs difíceis de adivinhar não substituem autorização.
- Upload direto com URL assinada, limite de tamanho e tipo, checksum, quarentena e sanitização.
- Storage privado, encryption, signed GET de curta duração; separar assets pessoais e imagens públicas.
- Não permitir scripts em SVG, URLs externas em arquivos, importação de CAD arbitrário, path traversal ou execução de fórmulas enviadas pelo usuário.
- Proteger endpoints de preço, upload, preview, NFC redirects e checkout com rate limits.
- Stripe: validar assinatura, replay e duplicatas de webhooks; usar fluxo compatível sem armazenar dados de cartão.
- CORS restrito, CSRF conforme autenticação, CSP, secrets em secret manager; env de exemplo sem credenciais.
- Logs sem dados pessoais desnecessários, sem URL NFC sensível ou conteúdo de logos.
- Retenção: eliminar drafts abandonados conforme política; manter pedidos e artefatos pelo período justificado por operação e obrigações legais.
- Backups automáticos Postgres e object storage; testar restauração periodicamente.
- CI com lint, typecheck, testes, análise de dependências, build e migrations revisadas.
- Staging separado; teste de pagamento e contas próprios. Deploy gradual e rollback de código/migrações conforme compatibilidade.

### Hospedagem inicial

- Next.js: Vercel ou host Node compatível.
- Medusa e worker Python: VPS/containers ou serviço gerenciado; não executar CAD demorado numa função serverless curta.
- PostgreSQL e Redis gerenciados ou em ambiente com backups e operação definida.
- Separar worker CAD do backend para impedir que um modelo complexo degrade checkout.
- Medir capacidade antes de ampliar workers; usar configuração por ambiente.

---

## 14. QA e critérios de aceite

### Casos de teste obrigatórios

| Área | Cenário | Esperado |
|---|---|---|
| Design | Nome vazio, longo, caracteres não suportados | Erro explícito ou opção alternativa |
| Texto | Fonte com componentes desconectados | Bloquear ou base contínua validada |
| Logo | SVG com script/URL externa, arquivo enorme | Rejeitar/sanitizar com segurança |
| Carrinho | Mesmo produto com dois nomes diferentes | Dois designs distintos preservados |
| Carrinho | Pronto e personalizado no mesmo pedido | Cada item segue seu fluxo; pedido e envio corretos |
| Pronto | Compra sem personalização | Não exige editor, aprovação nem cotação |
| Pronto | Dois clientes compram a última unidade | Só um pedido reserva o estoque |
| Preço | 25 chaveiros com 25 nomes diferentes | Preço unitário, sem desconto por quantidade |
| Preço | Cliente envia preço alterado | Servidor recalcula e rejeita |
| Snapshot | Usuário muda design após aprovação | Nova aprovação e cotação exigidas |
| Owner | Cliente acessa design de outro cliente | Acesso negado |
| Gaveta | Caixas sobrepostas, giradas, fora do limite | Erro e impedir compra |
| Gaveta | Caixa maior que área útil de impressão | Bloquear ou divisão aprovada |
| CAD | Job gera mesh inválida | Não fabricar, registrar motivo |
| Pagamento | Webhook duplicado | Um conjunto de jobs de produção |
| Fila | Worker morre após gerar arquivo | Recovery sem duplicar fabricação |
| NFC | Destino não corresponde à ordem | QC falha; regravar/testar |
| Mobile | Editor e checkout em tela pequena | Operável sem depender de drag/3D |
| Produção | Reimpressão por falha | Mesmo snapshot, consumo e motivo auditados |
| Entrega | Job sem QC | Não marcar fulfillment como despachado |

### Metas de qualidade propostas

- 100% dos preços calculados no servidor.
- 100% das configurações pagas vinculadas a snapshot imutável.
- 100% dos modelos de templates publicados validados digital e fisicamente.
- Atualização local de opções simples visualmente imediata; cotação com meta p95 < 2s sem CAD pesado em caminho síncrono.
- Jobs CAD pesados assíncronos com teto de tempo configurável.
- Regressão de dimensão: testes de golden models com tolerância definida por produto.
- Testar teclado e mobile com usuários; WCAG 2.2 AA como objetivo de projeto, não certificação.
- Nenhum segredo no repositório, nenhuma autorização baseada apenas em parâmetros do cliente.

---

## 15. Roadmap incremental

Duração indicativa para trabalho parcial de David. Cada fase pode ser lançada assim que cumprir critérios de aceitação; não esperar todas as famílias.

| Fase | Prazo sugerido | Entregas e critérios |
|---|---|---|
| 0 — Validação | Semana 1 | Confirmar registro de makecub.com, pesquisas, protótipos físicos, 3 templates testados, primeiros produtos prontos escolhidos, custos medidos |
| 1 — Fundação | Semanas 2–3 | Medusa + Next, GBP, produtos, Stripe test, storage, ambiente local/staging |
| 2 — Engine P0 | Semanas 4–5 | Nome, letra + nome, logo NFC restrito; schemas, preview, CAD e export |
| 3 — Compra | Semanas 6–7 | Compra de produtos prontos com estoque; snapshot, preço, carrinho, checkout, webhooks, e-mail e pedidos |
| 4 — Produção | Semanas 8–9 | Painel de jobs, slicing manual, QC, tracking, testes e documentação |
| 5 — Beta | Semanas 10–12 | 10–20 clientes piloto, correções, lançamento de catálogo P0 |
| 6 — B2B | Depois da validação | Troféus, medalhas, uploads avançados, CSV e orçamento em lote |
| 7 — Gavetas | 4–8 semanas adicionais | Editor dedicado, módulos, validação geométrica, export por peça |
| 8 — Escala | Conforme demanda | Planejamento de farm, otimização, integrações documentadas, NFC editável |

### Backlog inicial (pronto para issues)

| ID | Prioridade | Issue | Dependência |
|---|---|---|---|
| MC-001 | P0 | Criar monorepo, Compose, CI e env.example | — |
| MC-002 | P0 | Configurar Medusa e região GB/GBP | 001 |
| MC-003 | P0 | Storefront catálogo, PDP, cart e checkout base | 002 |
| MC-004 | P0 | Criar contratos de DesignTemplate, Design e snapshot | 001 |
| MC-005 | P0 | Criar API de drafts com acesso guest/account | 004 |
| MC-006 | P0 | Upload privado, segurança e assets | 005 |
| MC-007 | P0 | Worker Python, engine base, fila e cache | 004 |
| MC-008 | P0 | Gerador de chaveiro de nome e fixtures | 007 |
| MC-009 | P0 | Configurador chaveiro e preview | 005,008 |
| MC-010 | P0 | Gerador de letra e nome + editor | 007,009 |
| MC-011 | P0 | Upload logo restrito + gerador NFC | 006,007 |
| MC-012 | P0 | Motor de preço e cotação server-side | 004,008 |
| MC-013 | P0 | Aprovação e workflow de add-to-cart personalizado | 005,012 |
| MC-014 | P0 | Webhook pago e geração idempotente dos jobs | 013 |
| MC-015 | P0 | Admin de produção + download dos artefatos | 014 |
| MC-016 | P0 | QC, NFC programming e reimpressão | 015 |
| MC-017 | P0 | Shipping/tracking/email e páginas legais revisadas | 003,016 |
| MC-018 | P0 | Golden fixtures, E2E, segurança e beta | 009–017,025,026 |
| MC-019 | P1 | Templates de troféus e medalhas | 018 |
| MC-020 | P1 | Modo lote CSV, validação e quote B2B | 019 |
| MC-021 | P2 | Drawer planner 2D, drag/drop + teclado | 018 |
| MC-022 | P2 | Validador de layout, CAD modular e preços | 021 |
| MC-023 | P2 | Preview 3D gaveta, produção por peças | 022 |
| MC-024 | P3 | Batching, capacidade, estoque e dashboards | 018 |
| MC-025 | P0 | Produtos prontos: tipo de produto, variantes, estoque e compra direta | 003 |
| MC-026 | P0 | Pedido misto (pronto + personalizado) e produção de pronto sob demanda | 013,014,025 |

### Definition of Done para cada template

- [ ] Schema versionado e limites documentados.
- [ ] Testes automáticos de geometria, preço e parâmetros.
- [ ] Preview no mobile/desktop e alternativa acessível.
- [ ] Arquivo fabricável e instruções de material.
- [ ] Pelo menos amostras físicas dos casos extremos aprovadas.
- [ ] Fotos reais e descrição com dimensões, tolerâncias e cuidados.
- [ ] Custo, margem, disponibilidade e prazo calibrados.
- [ ] Checagem de segurança e direitos de uso.
- [ ] Fluxo completo compra -> QC -> embalagem demonstrado.

---

## 16. KPIs e decisões de escala

| Métrica | Por que acompanhar |
|---|---|
| Visita → início de design | Clareza da oferta |
| Design iniciado → aprovado | Usabilidade do configurador |
| Vendas e margem: prontos vs. personalizados | Onde investir o catálogo |
| Giro de estoque dos prontos | Evitar peça parada |
| Carrinho → pagamento | Preço, prazo e checkout |
| Ticket médio | Upsell e B2B |
| Margem de contribuição por família | Rentabilidade real |
| CAC e contribuição após aquisição | Limite de marketing |
| Horas de máquina/pedido | Capacidade |
| Minutos humanos/pedido | Automação |
| Falhas/reimpressões | Qualidade |
| Despachos no prazo | Confiança |
| Recompras e pedidos de clubes | Retenção |
| Custo previsto vs. real | Calibração do motor |

Review semanal de catálogo e operação, mensal de preços e capacidade. Só ampliar farm quando houver fila consistente, margem real positiva, cumprimento de prazo e condições adequadas. Priorizar automatizar tarefas frequentes medidas, não funcionalidades especulativas.

---

## 17. Comandos e primeiras ações técnicas

Não fixar comandos de bootstrap de terceiros até confirmar versão de Medusa desejada. Começar assim:

```bash
mkdir makecub-uk
cd makecub-uk
git init
mkdir -p apps services/geometry packages docs infra fixtures
```

- Selecionar starter Medusa/Next compatível com a experiência da Yespack.
- Configurar lockfile, CI, Docker Compose e serviços locais.
- Dentro da aplicação Medusa, seguir documentação da versão instalada para módulos, links, workflows e plugins.
- Definir JSON Schema comum e gerar tipos para TypeScript/Python.
- Antes do editor completo, implementar um vertical slice: escolher nome -> preview -> cotar -> pagar em sandbox -> gerar modelo -> imprimir fisicamente.
- Registar no README configuração local, scripts e migrações reproduzíveis.

### Variáveis de ambiente sugeridas (nomes de projeto; adaptar a providers)

```dotenv
DATABASE_URL=
REDIS_URL=
MEDUSA_BACKEND_URL=
NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY=
STRIPE_SECRET_KEY=
STRIPE_WEBHOOK_SECRET=
S3_ENDPOINT=
S3_BUCKET=
S3_ACCESS_KEY_ID=
S3_SECRET_ACCESS_KEY=
GEOMETRY_SERVICE_URL=
GEOMETRY_SERVICE_TOKEN=
EMAIL_PROVIDER_API_KEY=
STOREFRONT_ORIGIN=https://makecub.com
```

Variáveis privadas nunca expostas em NEXT_PUBLIC_*, exceto chaves explicitamente destinadas ao cliente pelo provider.

### Brief para iniciar com Codex

```text
Leia este PRD da MakeCub (makecub.com) e implemente somente o vertical slice P0 de chaveiros com nome.
Use Medusa v2 e Next.js/TypeScript, versões fixadas e compatíveis.
Mantenha a operação UK isolada da Yespack Brasil.

Entregue primeiro a arquitetura local, contratos DesignTemplate/Design/Snapshot
e o gerador Python de chaveiro. Utilize modelos próprios e fontes licenciadas.
O preview precisa refletir os parâmetros reais. O preço deve ser calculado no
servidor. Cada design comprado deve ter snapshot imutável e job idempotente
criado somente após confirmação confiável de pagamento.

Inclua testes Vitest/pytest/Playwright, fixtures para dimensões e textos,
instruções de execução local, env.example sem segredos e documentação.
Não invente APIs Medusa nem integre impressora automaticamente. Valide a
documentação da versão instalada antes de implementar rotas e workflows.

Divida em pequenos commits, documente decisões e bloqueios, e só depois
prossiga para letras, NFC, troféus e editor de gavetas por etapas.
```

---

## 18. Prioridades imediatas (primeiros 7 dias)

- [ ] Concluir registro de makecub.com, confirmar conflitos de marca, definir identidade visual e configurar DNS quando a hospedagem estiver pronta.
- [ ] Criar projeto Git separado e reutilizar apenas componentes adequados da Yespack.
- [ ] Imprimir 3 protótipos de chaveiro, 2 letras e 2 logos NFC.
- [ ] Medir massa, tempo, perda de material, taxa de falha e minutos humanos.
- [ ] Confirmar preço e disponibilidade real dos consumíveis.
- [ ] Definir 3 templates publicáveis e paleta inicial.
- [ ] Escolher de 3 a 5 produtos prontos, imprimir amostras e medir custo.
- [ ] Fazer esquema de dados e protótipo de editor de chaveiro.
- [ ] Fazer primeira compra teste ponta a ponta assim que infraestrutura estiver funcional.
- [ ] Consultar fontes legais, seguros e obrigações antes de abrir a loja publicamente.

**Decisão principal da MakeCub:** começar com uma experiência excelente de personalização de poucos produtos e uma seleção pequena de produtos prontos, usando uma impressora e validação manual de slicing. O ativo estratégico é o motor paramétrico e a integração entre design, comércio e fabricação. O configurador de gavetas e vendas B2B virão como expansão do mesmo sistema, não como projetos desconectados.
