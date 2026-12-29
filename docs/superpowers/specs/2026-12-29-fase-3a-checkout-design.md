# Fase 3a — Checkout de visitante (design)

**Data:** 2026-12-29 · **Status:** aprovado pelo responsável (2026-12-29)
**Depende de:** Fase 2a (módulos `product-specs` e `wholesale`, validação de quantidade na conclusão), Fase 2b (páginas da loja em `(loja)`, carrinho em `/carrinho`) e Fase 2c.
**Fontes:** `YESPACK_PROJETO.md` §2, §5, §6, §7 e Fase 3; `docs/superpowers/plans/2026-12-28-roadmap-ate-producao.md` (Fase 3 e "Herdado da parte 2 → Checkout").

## Intenção e o porquê

A Fase 3 fecha a compra: dados do cliente, entrega, pagamento e e-mails, tudo em sandbox. Ela tem quatro sistemas independentes e foi dividida (decisão do responsável, 2026-12-29):

- **3a (este documento):** checkout de visitante e telas, sem serviço externo. Pagamento e frete são de teste.
- **3b:** Mercado Pago (Checkout Pro, PIX e cartão, webhooks).
- **3c:** Melhor Envio (cotação, frete grátis sazonal, etiqueta, rastreio).
- **3d:** e-mails transacionais no Amazon SES.

A 3a existe para que a 3b e a 3c só pluguem o provider no passo certo, sem refazer telas. O cliente principal é a confeitaria que compra de 50 a 500 caixas, muitas vezes com CNPJ, e compra pelo celular. Por isso o checkout tem de ser curto no celular e já colher os dados que a nota fiscal (emitida pelo FacilWork, Fase 4) e a etiqueta (Melhor Envio, 3c) exigem.

## Objetivos

1. Página única `/checkout` (pt-BR, sem país na URL), no celular primeiro, com as seções em ordem: Contato, Comprador, Entrega, Frete, Pagamento e o resumo do pedido.
2. Comprador **pessoa física** (CPF) ou **empresa** (CNPJ, razão social, situação no ICMS e Inscrição Estadual quando contribuinte). Documento sempre obrigatório e conferido pelo dígito, na loja e no backend.
3. Endereço brasileiro com CEP, número e bairro separados (a etiqueta da 3c precisa deles). Endereço da nota igual ao da entrega por padrão, com opção de informar outro.
4. Uma opção de frete de teste e o pagamento de teste do Medusa, para fechar um pedido de ponta a ponta sem credencial.
5. Página de pedido confirmado em português.
6. Remover as telas do starter (checkout, pedido, conta), o `@medusajs/ui-preset`, o `@config` legado e os 17 avisos de lint que moram nelas.
7. Resolver os herdados do checkout da 2b: `/carrinho` mostra o erro do retorno do pagamento; "Voltar ao carrinho" aponta para `/carrinho`; o checkout aberto direto pela URL com linha acima do estoque ou fora das regras mostra a mensagem antes de tentar concluir.

## Não objetivos (desta parte)

- Mercado Pago, Melhor Envio, SES e Cloudflare Tunnel (3b, 3c, 3d). A única chamada externa da 3a é a consulta de CEP.
- Frete grátis sazonal (3c, ver "Registrado para a 3c").
- Retirada na fábrica: **não existe** (decisão do responsável, 2026-12-29). A entrega é sempre por transportadora.
- Cadastro, login e páginas de conta. O "cadastro opcional" do `YESPACK_PROJETO.md` fica para depois; a 3a é só visitante.
- Recompra, listas, recuperação de carrinho.
- Os demais herdados da 2b fora do checkout (cupom que some, selo do carrinho, estimativa com o carrinho, honeypot): continuam no roadmap.

## Anti-objetivos

- Um pedido criado sem CPF/CNPJ válido, mesmo chamando a API direto.
- Um pedido que fura mínimo, múltiplo ou estoque (as regras da 2a valem na conclusão).
- Preço calculado na loja valendo mais que o do servidor.
- A opção de frete de teste chegar à produção sem estar identificada como fictícia.
- Pedir ao cliente, depois da compra, um dado que a nota ou a etiqueta exigem.

## Restrições

- Todas as da 2b e 2c continuam: pt-BR, região fixa no Brasil, sem país na URL, sem WhatsApp, páginas de conta escondidas, erros esperados com `console.warn(msg, error)`.
- Fluxo padrão do carrinho do Medusa 2.25 (e-mail, endereços, método de entrega, sessão de pagamento, concluir). A 3b troca o provider de pagamento e a 3c o de frete sem mudar o fluxo.
- Cada hook de workflow aceita um único handler. A validação do comprador na conclusão entra em `apps/backend/src/workflows/hooks/validate-cart-quantity.ts`, que já usa `completeCartWorkflow.hooks.validate`.
- Nada da Yespack em código de plataforma. Os textos fictícios da opção de frete ficam no seed da loja.
- Typecheck do backend também sem `apps/backend/.medusa/types`.
- `/checkout` e `/pedido/*` com `noindex` e bloqueados no `robots.txt`.

## Abordagens consideradas

- **A. Checkout novo nas rotas da loja (escolhida pelo responsável).** Página em `(loja)/checkout`, componentes da marca, fluxo padrão do Medusa. Os dados do comprador vão no metadata do carrinho e passam para o pedido, conferidos no backend ao concluir. As telas do starter saem. Mais trabalho agora, e a 3b/3c só pluguem o provider.
- **B. Adaptar o checkout do starter.** Mais rápido no começo, mas é feito para o Stripe, em várias etapas, com país na URL, estilo antigo e os avisos de lint. Cobraria na 3b.
- **C. Rota própria no backend que faz tudo numa chamada.** Tela mais simples, mas sai do fluxo que os providers de pagamento e frete esperam. Descartada.

## O que foi decidido

### Página `/checkout`

Uma página, seções abertas em ordem; cada seção confere os seus dados antes de liberar a próxima, e o cliente pode voltar e editar qualquer uma. Esboço no celular:

```
1 Contato      e-mail, telefone
2 Comprador    ( ) Pessoa física  ( ) Empresa
               PF: nome completo, CPF
               PJ: CNPJ, razão social, nome de quem recebe
                   ICMS: ( ) Contribuinte → IE  ( ) Isento  ( ) Não contribuinte
3 Entrega      CEP, rua, número, complemento, bairro, cidade, UF
               [x] Endereço da nota é o mesmo da entrega
4 Frete        ( ) Entrega de teste [FICTÍCIO] — R$ 25,00
               prazo: produção + entrega
5 Pagamento    ( ) Pagamento de teste
─ Resumo       linhas com faixa de atacado, cupom, subtotal, frete, total
[ Finalizar pedido ]
```

No desktop, o resumo vai para uma coluna à direita.

- Sem carrinho, ou com carrinho vazio, `/checkout` redireciona para `/carrinho`.
- Antes de liberar as seções, a página roda a mesma checagem de quantidade e estoque do carrinho. Linha fora da regra mostra a mensagem e o link "Voltar ao carrinho" (`/carrinho`), sem deixar finalizar.
- O total mostrado vem sempre do carrinho do servidor.
- "Finalizar pedido" desabilita enquanto envia. Erro recusado pelo servidor (quantidade, estoque, documento) aparece no topo da página com o texto do servidor, sem perder o que foi preenchido.

### Comprador

- **PF:** nome completo e CPF.
- **PJ:** CNPJ, razão social, situação no ICMS e o nome de quem recebe. A situação tem as três opções da NF-e (chamada minha, para não juntar dois casos que a nota separa): **Contribuinte** (com o número da Inscrição Estadual: texto livre, até 20 caracteres, só dígitos e `.-/`), **Contribuinte isento** e **Não contribuinte**.
- CPF e CNPJ aceitam com ou sem pontuação e são guardados só com dígitos. Conferidos pelo dígito verificador; sequências repetidas (`000…`, `111…`) são inválidas.
- Telefone obrigatório (a etiqueta da 3c exige). Formato brasileiro, 10 ou 11 dígitos com DDD.
- **Guarda:** `cart.metadata.buyer`, que passa para `order.metadata.buyer` na conclusão (o construtor confirma que o Medusa 2.25 copia o metadata do carrinho para o pedido; se não copiar, o hook copia). Formato:

```json
{
  "type": "pf" | "pj",
  "document": "12345678909",
  "name": "Nome completo (PF) ou quem recebe (PJ)",
  "company_name": "só PJ",
  "icms": "só PJ: \"contribuinte\" | \"isento\" | \"nao_contribuinte\"",
  "state_registration": "só PJ contribuinte: o número da IE"
}
```

- O backend recusa a conclusão (no hook de validação) se `buyer` faltar, o tipo não bater com o tamanho do documento, o dígito não conferir, ou PJ vier sem razão social, sem situação no ICMS, ou contribuinte sem Inscrição Estadual. Mensagens em português.
- O e-mail do contato é também o e-mail da nota. Não há campo separado (chamada minha).
- Este formato entra em `docs/contratos/` como contrato para o FacilWork (Fase 4).

### Endereço

- Campos: CEP (8 dígitos), rua, número, complemento (opcional), bairro, cidade, UF (lista das 27).
- No Medusa: `postal_code` (só dígitos), `address_1` = rua, `address_2` = complemento, `city`, `province` = UF, `country_code` = `br`, `phone`, `first_name`/`last_name` de quem recebe, `company` = razão social (PJ). Número e bairro em `address.metadata.number` e `address.metadata.neighborhood` (chamada minha: a etiqueta da 3c lê separados).
- Endereço da nota: por padrão igual ao da entrega (o mesmo conteúdo vai em `billing_address`). Desmarcando, abre um segundo endereço com os mesmos campos (chamada minha).
- **Preenchimento pelo CEP (aprovado pelo responsável, 2026-12-29):** ao completar 8 dígitos, rua, bairro, cidade e UF são preenchidos pela consulta de CEP, e o cliente completa número e complemento. Os campos continuam editáveis.
  - A consulta passa por uma rota do backend, `GET /store/cep/:cep` (com a chave publicável), que chama o ViaCEP e, se ele falhar, a BrasilAPI (chamada minha: no backend não há CORS, dá para guardar em cache e trocar de serviço sem mexer na loja). Tempo-limite de 3 s por serviço; resposta guardada em cache por 24 h.
  - CEP inexistente: "CEP não encontrado. Confira o número ou preencha o endereço." Serviço fora do ar ou lento: o cliente digita tudo, sem mensagem de erro bloqueante.
  - CEP de cidade inteira (sem rua e bairro): preenche cidade e UF e deixa rua e bairro para o cliente.
  - O código IBGE da cidade que a consulta devolve vai em `address.metadata.ibge_code` (a nota fiscal exige). Endereço digitado à mão fica sem o código; o FacilWork resolve na Fase 4.
  - Nada da Yespack nessa rota: ela é de plataforma e vale para qualquer loja brasileira.

### Frete e pagamento de teste

- O seed da loja cria o que falta para haver entrega: fulfillment set, área de atendimento Brasil, perfil de envio padrão e uma opção de preço fixo chamada **"Entrega de teste [FICTÍCIO]"**, R$ 25,00, provider `manual_manual`. Idempotente, como o resto do seed.
- Pagamento: `pp_system_default`, já na região. Aparece como "Pagamento de teste".
- O prazo mostrado na seção Frete é "produção + entrega": o maior prazo de produção entre as linhas (da ficha técnica, quando houver) mais um prazo de entrega fixo de teste (chamada minha: 5 dias úteis, no seed, substituído pela cotação na 3c).

### Pedido confirmado

- Rota `/pedido/[id]/confirmado`, `noindex`. Mostra número do pedido, e-mail, itens com quantidades e preços, endereço, frete, total e o texto "Você vai receber a confirmação por e-mail" (o e-mail chega na 3d).
- Não mostra CPF/CNPJ completo (só os 3 últimos dígitos, chamada minha).

### Retirada do starter

- Saem `app/[countryCode]/` inteiro (checkout, pedido, conta, transferência), `app/api/payment-return` (Stripe; a 3b faz o retorno do Mercado Pago), `modules/checkout`, `modules/order`, `modules/account` e o que só eles usam, `@medusajs/ui-preset`, o `@config` legado e os 17 avisos de lint.
- Redirects permanentes: `/br/checkout` e `/checkout` do starter → `/checkout`; `/br/order/[id]/confirmed` → `/pedido/[id]/confirmado`; `/br/account/*` → `/`.
- `/carrinho` mostra a mensagem quando chega com `?error=payment_failed` ("Não foi possível concluir o pagamento. Tente de novo.") ou `?error=order_failed` ("Não foi possível criar o pedido. Tente de novo."), para a 3b usar.

## Registrado para a 3c (decisão do responsável, 2026-12-29)

**Frete grátis sazonal**, configurado no admin quando o responsável quiser:

- Ligado ou desligado.
- Valor mínimo da compra, opcional (vazio = qualquer valor).
- Início e fim, opcionais; fora do período desliga sozinho.
- Com a regra ativa, a opção **mais barata** da cotação aparece como "Frete grátis" (R$ 0,00). As outras mantêm o preço. A etiqueta é comprada pelo preço real (a loja paga).
- Sem cotação (API fora do ar), não há frete grátis: vale a regra de não inventar preço.

## Deixado para o construtor

- Componentes de formulário e layout da seção, com `packages/ui` (arquivos novos só se faltar algo).
- Como a página conversa com o carrinho (server actions do `lib/data/cart.ts` ou novas), desde que o total venha do servidor.
- Mensagens de validação de campo, desde que em português e curtas.

## Aceite

No celular, a partir de um carrinho com itens válidos, um visitante PF e um PJ (contribuinte com IE, isento e não contribuinte) concluem o pedido com o frete e o pagamento de teste e veem a página de pedido confirmado. O pedido no admin tem `metadata.buyer`, os endereços com número e bairro e o total igual ao do carrinho. CPF/CNPJ inválido, PJ sem razão social, sem situação no ICMS ou contribuinte sem IE, e quantidade fora da regra são recusados pelo backend mesmo chamando a API direto. As rotas do starter redirecionam e não sobra aviso de lint delas.
