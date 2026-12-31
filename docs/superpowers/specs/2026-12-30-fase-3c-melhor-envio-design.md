# Fase 3c — Frete pelo Melhor Envio (design)

Base: `YESPACK_PROJETO.md` §7, roadmap `docs/superpowers/plans/2026-12-28-roadmap-ate-producao.md` (Fase 3, parte 3c, "Para a 3c: frete grátis sazonal" e os itens "Herdado da parte 3a"), a 3a e a 3b já em `main`, e o contrato `docs/contratos/produto-especificacoes.md`.

## Intenção e o porquê

Hoje o checkout tem uma única "Entrega de teste [FICTÍCIO]" de preço fixo. A 3c troca isso pelo frete real: o cliente vê as opções de transportadora do Melhor Envio, com preço e prazo calculados para o CEP dele e para o que está no carrinho, e escolhe a que prefere (a mais rápida, a mais barata ou outra). O valor escolhido entra no total e é cobrado pelo Mercado Pago.

A Yespack vende embalagens **desmontadas** e em quantidade de atacado: o frete depende muito do volume e do peso do pedido, e um preço inventado ou um frete grátis por engano custa dinheiro de verdade. Por isso a cotação vem sempre do Melhor Envio e, sem cotação, não se vende.

**Decisão do responsável (2026-12-30): a loja só cota e registra o frete.** O FacilWork emite a NF-e e compra a etiqueta no Melhor Envio (a etiqueta pede a chave da nota, e a expedição dos marketplaces já é feita lá). O pedido sai da loja com tudo o que o FacilWork precisa para comprar a etiqueta: o serviço escolhido, os volumes e os valores.

## Objetivos

- Cotação real do Melhor Envio (sandbox nesta fase) no **carrinho** (campo de CEP) e no **checkout** (etapa de entrega, depois do endereço).
- Cada opção mostra transportadora e serviço, preço e o prazo total: **prazo de produção + prazo da transportadora**, em dias úteis.
- Volumes calculados pelas regras da Yespack (abaixo).
- Frete grátis configurável no admin, com valor mínimo, período e estados.
- Com o Melhor Envio fora do ar, o checkout **bloqueia** com aviso e nova tentativa, sem preço inventado.
- O pedido guarda o frete escolhido de forma completa e estável, pronto para a Fase 4 levar ao FacilWork.
- Sai a "Entrega de teste [FICTÍCIO]" (código, perfil e bancos já existentes).

## Não objetivos (desta parte)

- Compra de etiqueta, NF-e, rastreio e status de entrega: são do FacilWork, ligados na Fase 4 (`fulfillment.updated`).
- Estimativa de frete na página do produto (decisão do responsável: depois).
- Opção fixa de reserva ("Entrega a combinar"): pode vir depois, se fizer falta.
- Retirada na fábrica e frete internacional. *Minha decisão: não foram pedidos.*
- Checkout Transparente (3e) e e-mails (3d).

## Anti-objetivos

- **Preço de frete inventado** ou frete grátis aplicado sem a regra valer: sem cotação válida, não há opção para escolher.
- O navegador decidir o preço: o valor do frete é sempre recalculado no backend.
- Mostrar um prazo diferente do que o pedido guarda.
- Comprar etiqueta pela loja.
- Credenciais no Git, no log ou no navegador.

## Regras de negócio (do responsável)

### Dados de envio por unidade

Cada caixa vai **desmontada**, como uma folha plana. Por variante (com herança do produto, como as especificações de hoje):

| Dado | Onde fica | Observação |
|---|---|---|
| Tamanho da folha aberta (comprimento × largura, cm) | `length` e `width` nativos da variante | já são as "medidas de expedição" do contrato |
| Espessura da folha (cm) | `height` nativo da variante | ex.: 0,04 cm; *minha decisão:* espessura separada da gramatura, porque papéis de mesma gramatura têm espessuras diferentes (o responsável concordou com o cálculo) |
| Peso por unidade (g) | `weight` nativo da variante | se vazio, calculado: área da folha (m²) × gramatura (`grammage_gsm` das especificações) |
| Prazo de produção (dias úteis) | `production_days` das especificações (já existe) | por item; 0 = sai na hora. **Vazio conta como 0, sem travar a cotação** (decisão do responsável). A validação e o contrato passam a aceitar 0 (hoje aceitam de 1 a 100000) |

*Minha decisão:* reaproveitar os campos nativos e as especificações, sem campo novo de banco, porque o contrato já os define como medidas de expedição e o FacilWork já os preenche ao criar o produto. O widget do admin passa a rotular esses campos com o sentido acima ("folha aberta", "espessura por unidade", "peso por unidade") e a mostrar o peso calculado quando o campo estiver vazio. O texto do contrato é atualizado.

Sem os dados suficientes (sem folha, ou sem peso e sem gramatura), o item não é cotável: a loja não mostra frete para esse carrinho e avisa que o frete daquele produto precisa ser combinado (e o checkout não finaliza). *Minha decisão:* melhor travar do que cotar errado; o seed preenche os produtos fictícios.

### Volumes

- Peso do pedido = soma de (quantidade × peso por unidade).
- **Peso de cada volume arredondado para cima, ao quilo inteiro** (decisão do responsável: 800 g vira 1 kg, 28,9 kg vira 29 kg). É essa folga que cobre a embalagem de envio: não há acréscimo separado de peso nem de medidas.
- **Máximo de 30 kg por volume, já arredondado.** Número de volumes = o menor que deixe cada volume com até 30 kg depois do arredondamento.
- **Divisão por igual:** as unidades são repartidas para que os volumes fiquem com pesos o mais parecidos possível (35 kg → 2 de ~17,5 kg; 65 kg → 3 de ~21,7 kg).
- Modelos diferentes **podem ir juntos** no mesmo volume.
- Medidas de cada volume: comprimento e largura = os da maior folha do volume; altura = soma das espessuras das unidades daquele volume. A cubagem não limita a divisão, mas vai na cotação.
- *Minha decisão:* valor declarado (seguro) de cada volume = parte proporcional ao peso do valor dos itens. O cliente não vê.

### Prazo

- Prazo de produção do pedido = **o maior** `production_days` entre os itens.
- Prazo mostrado em cada opção = produção + prazo da transportadora devolvido pelo Melhor Envio ("chega em até N dias úteis"). O pedido guarda os dois números.

### Opções mostradas

- O cliente vê todas as opções cotadas com sucesso e escolhe. As que o Melhor Envio devolver com erro para aquele destino ou peso (ex.: Correios acima do limite) não aparecem.
- *Minha decisão:* os serviços oferecidos ficam listados no perfil da loja (`stores/yespack/profile.json`); cada um vira uma opção de entrega no Medusa. Começa com Correios PAC e SEDEX e Jadlog .Package e .Com; o responsável ajusta a lista.

### Frete grátis

Configurado no admin (página própria). **Uma regra só por loja** nesta fase (decisão do responsável); várias regras ao mesmo tempo podem vir depois. A regra tem:

- ligado ou desligado;
- valor mínimo da compra, opcional (vazio = qualquer valor). *Minha decisão:* compara com o subtotal dos itens depois dos descontos, sem o frete;
- início e fim, opcionais; fora do período desliga sozinho. *Minha decisão:* datas no fuso `America/Sao_Paulo`, inclusivas;
- **estados**, opcional (vazio = Brasil todo), com atalhos por região (Sudeste = SP, RJ, MG, ES; Sul; Centro-Oeste; Nordeste; Norte). O estado vem do CEP de entrega.

Com a regra valendo para aquele carrinho e CEP, **só a opção mais barata** da cotação aparece como "Frete grátis" (R$ 0,00); as outras mantêm o preço. Sem cotação, não há frete grátis. A loja paga a etiqueta pelo preço real: o pedido guarda o preço real e o cobrado.

### Melhor Envio fora do ar

*Minha decisão:* quando o Melhor Envio responde, mas nenhum serviço atende o pedido (destino ou medidas fora dos limites), a mensagem é outra: "Não encontramos opção de entrega para este pedido. Fale conosco para combinar o frete.", sem "tentar de novo". O responsável informou que não há folha grande a ponto de estourar os limites, então é um caso raro.

Erro, tempo esgotado ou resposta inválida: o carrinho e o checkout mostram "Não conseguimos calcular o frete agora. Tente de novo em alguns minutos.", com botão de tentar de novo, e o checkout não finaliza. Decisão do responsável (opção A).

## Abordagem

Três caminhos considerados:

1. **Provider de fulfillment do Medusa com preço calculado (escolhido pelo responsável).** Cada serviço do Melhor Envio é uma opção de entrega `price_type: "calculated"`; um provider `melhorenvio` calcula o preço. O valor entra no carrinho e no pedido pelo caminho padrão do Medusa (inclusive o recálculo quando o carrinho muda), o navegador não consegue mexer no preço e o pedido guarda o serviço. Custo: as opções precisam estar cadastradas (o seed cria).
2. Cotação própria fora do mecanismo de frete, gravando um valor manual no carrinho: mostra qualquer serviço sem cadastro, mas reimplementa preço, validação e pedido, e abre espaço para preço adulterado.
3. Plugin pronto da comunidade: imaturo para a 2.25 e sem as regras da Yespack (folha desmontada, 30 kg, frete grátis por estado, prazo de produção).

## Como (decidido)

- **Provider `melhorenvio`** (`AbstractFulfillmentProviderService`), registrado no módulo de fulfillment junto com o `manual` (hoje o fulfillment vem do padrão do `defineConfig`; passa a ser declarado em `modules.ts`, no padrão condicional do pagamento). `canCalculate` verdadeiro; `calculatePrice` devolve o preço da opção, já com o frete grátis aplicado quando a regra vale.
- **Uma cotação por carrinho para todas as opções:** a primeira opção calculada chama o Melhor Envio com todos os serviços da lista; o resultado fica em cache curto, com chave pela origem, CEP de destino, volumes e serviços. As outras opções leem do cache. *Minha decisão:* cache de 10 minutos; qualquer mudança de itens, quantidades ou CEP muda a chave.
- O provider roda no contêiner do módulo de fulfillment e não lê outros módulos. Os itens do contexto já trazem `weight/length/width/height` da variante; o que falta (gramatura para o peso calculado, a regra de frete grátis, o subtotal com desconto) chega pelo contexto de cálculo do workflow (`setCalculatedShippingPricingContext` ou equivalente). O construtor escolhe o mecanismo exato.
- **Dados guardados no método de entrega do pedido** (`data` do shipping method): id e nome do serviço, transportadora, preço real cotado, preço cobrado, se foi frete grátis, prazo da transportadora, prazo de produção, prazo total e a lista de volumes (peso, medidas, valor declarado). É esse pacote que a Fase 4 manda ao FacilWork. O admin mostra esses dados na página do pedido (quadro "Frete").
- **Conclusão do pedido (decisão do responsável): o valor pago é honrado.** A conclusão vem sempre depois do pagamento, então uma mudança de frete (regra de frete grátis que acabou, preço do Melhor Envio que mudou, Melhor Envio fora) nunca recusa o pedido: ele sai com o valor do método de entrega, e o registro ganha `honored`, `honored_reason` (`rule_ended`, `price_changed` ou `melhorenvio_unavailable`) e, se houver, a cotação atual. O registro é atualizado quando a sessão de pagamento é criada; só é recusado o método sem registro montado no servidor.
- **Loja:**
  - `/carrinho`: campo de CEP; ao informar, o carrinho recebe o endereço de entrega mínimo (CEP, UF e país, pela consulta de CEP que já existe) e a loja mostra as opções com preço e prazo. Escolher ali é opcional. No checkout, o CEP já vem preenchido.
  - `/checkout`, etapa de entrega: lista as opções com os preços calculados (a lista de opções do Medusa não traz o preço calculado; cada opção é calculada pelo backend), prazo total e a marca "Frete grátis" na opção que tiver.
  - O prazo por opção vem da cotação. *Minha decisão:* uma rota da Store API devolve, para o carrinho, cada opção com preço e prazos lidos do mesmo cache, para a loja não depender de metadados fixos.
  - Erro de cotação: aviso e "tentar de novo"; sem opção válida o checkout não segue.
- **Frete grátis:** módulo próprio com a regra única da loja, página "Frete grátis" no admin (padrão da página "Atacado") e workflow para salvar.
- **Origem:** o local de estoque recebe o endereço de origem (CEP incluído) pelo perfil da loja, aplicado pelo seed. Hoje ele não tem CEP.
- **Ambiente e credenciais:** variáveis novas no backend (nomes em `.env.template`, valores nunca no Git): token do Melhor Envio, ambiente (`sandbox` ou `production`, explícito) e o identificador da aplicação no cabeçalho `User-Agent` exigido pela API. Em homologação ficam no SSM em `/facilecommerce/yespack/`, gravadas pelo responsável. *Minha decisão:* como a homologação roda com `NODE_ENV=production` e usa o sandbox, a validação de produção exige o ambiente explícito em vez de bloquear o endereço do sandbox; a troca para `production` é item do lançamento.
- **Entrega de teste removida:** sai `testShipping` do perfil e do seed. O seed passa a criar o perfil de envio, o conjunto de fulfillment, a zona e as opções do Melhor Envio sem depender dela, e apaga a opção "Entrega de teste [FICTÍCIO]" de um banco que já a tenha (o de homologação tem).
- **Herdados da 3a resolvidos aqui** (código que esta parte reescreve):
  - local sem zona de atendimento com `TypeError` sem explicação;
  - fulfillment set achado só pelo nome `<local> - envio`;
  - o seed não atualiza uma opção existente;
  - rótulos "Padrão" e "Entrega padrão" fixos no código de plataforma;
  - "Frete a escolher" piscando no resumo;
  - 404 da BrasilAPI guardado 24 h como CEP inexistente.

## Restrições

- Medusa 2.25.5. Store API pública com chave publicável; a cotação passa pelos endpoints de opções de entrega do Medusa (`POST /store/shipping-options/:id/calculate`) e pela rota de prazos.
- Melhor Envio: `POST /api/v2/me/shipment/calculate`, sandbox em `sandbox.melhorenvio.com.br`, token com permissão de cálculo de frete.
- Limite de chamadas: a cotação é cara; o cache e o limite por IP (no padrão da rota de CEP) evitam abuso pelo campo de CEP do carrinho.
- Testes automatizados sem rede (API do Melhor Envio simulada). Suítes e typecheck passam, inclusive o typecheck do backend sem `.medusa/types`.

## Aceite

No sandbox, na loja em 390 px:

1. O frete muda com o CEP (capital próxima × outra região) e com a quantidade.
2. Um pedido de ~35 kg sai cotado em 2 volumes; um de ~65 kg em 3. Cada volume vai com o peso arredondado para cima ao quilo inteiro e no máximo 30 kg. Os volumes gravados no pedido batem com a regra.
3. O prazo mostrado em cada opção é produção (o maior entre os itens) + transportadora, e é o mesmo gravado no pedido.
4. Frete grátis: ligado só para o Sudeste com valor mínimo, a opção mais barata vira R$ 0,00 para um CEP de SP acima do mínimo; não vira abaixo do mínimo, fora do período nem para um CEP de PE. O pedido guarda o preço real e o cobrado.
5. Melhor Envio simulado fora do ar: aviso, "tentar de novo", e nenhum pedido sai sem frete.
6. CEP informado no carrinho chega preenchido no checkout; mudar o CEP ou a quantidade recota.
7. Um pagamento aprovado pelo Mercado Pago (cartão `APRO`) gera pedido com o frete cobrado no total e o quadro "Frete" no admin.
8. A "Entrega de teste [FICTÍCIO]" não aparece mais, nem no banco de homologação.

## Do responsável

- Conta **sandbox** do Melhor Envio e o token (gravado por ele no SSM e no `.env` local).
- Endereço e CEP de origem (pode ser fictício no sandbox).
- Conferir a lista inicial de serviços (Correios PAC e SEDEX, Jadlog .Package e .Com).
- Antes do lançamento: dados de envio reais dos produtos (folha, espessura, peso ou gramatura, prazo).

## Para o construtor

- O mecanismo exato para levar gramatura, regra de frete grátis e subtotal ao provider.
- O algoritmo de repartição por igual (qualquer um que deixe os pesos o mais parecidos possível e respeite 30 kg).
- Os códigos de serviço do Melhor Envio e o formato exato do corpo da cotação (conferir na documentação oficial).
- O desenho visual do campo de CEP no carrinho e da lista de opções, no padrão das telas da 3a.
