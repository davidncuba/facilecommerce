# Carrinho: pausa na quantidade, spinner e ordem do frete

Pedido do responsável no aceite da 3c (2026-12-31), aprovado como está abaixo.

**Por quê:** cada clique em + ou − salvava a quantidade e recotava o frete na hora. Quatro cliques geravam quatro gravações e quatro consultas ao Melhor Envio, e o frete antigo ficava na tela sem aviso.

**O que muda (só na loja):**
- Cliques em + e − mudam o número na hora; a quantidade só é salva depois de 1 s sem novo clique (`QUANTITY_PAUSE_MS`). Digitar e confirmar (Enter ou sair do campo) salva na hora. Remover durante a pausa cancela a gravação.
- Da primeira mudança até a gravação terminar, a linha fica pendente (`lib/yespack/cart-pending.ts`). Nesse tempo o quadro do frete mostra um spinner com "Recalculando o frete…" e esconde as opções. "Finalizar compra" fica desligado com spinner, para o checkout não ler o carrinho de antes. A cotação pelo CEP também mostra o spinner ("Calculando o frete…").
- As opções de frete vêm do mais barato para o mais caro; no empate, a mais rápida primeiro. Vale no carrinho e no checkout (`retrieveFreight`).

**Abordagens consideradas:** a espera no seletor compartilhado de `packages/ui` (fora do escopo: o pacote não é alterado) ou na linha do carrinho (escolhida). Para o estado pendente, um evento de janela ou um store pequeno com `useSyncExternalStore` (escolhido: o frete e o botão leem o mesmo valor sem prop drilling).

**Fora:** a página do produto (não cota frete). Sair do carrinho por outro link dentro do 1 s descarta a última mudança.
