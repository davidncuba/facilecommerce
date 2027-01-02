# Fase 3f — Qualidade da integração do Mercado Pago

Aprovado pelo responsável em 2027-01-02 ("sim faz isso depois ja testo novamente").

## Por quê

O pagamento de teste na homologação passou a ser recusado pela tela do Mercado Pago antes de qualquer tentativa no cartão ("Não foi possível processar seu pagamento"). O relatório de qualidade da integração no painel do MP dá 56/100: faltam dois requisitos obrigatórios (descrição na fatura e 3DS) e os dados do comprador que o antifraude usa (nome, documento, telefone). Hoje a Order leva só o e-mail e um item genérico. O checkout da loja já coleta esses dados; falta repassá-los.

## O que muda

- **Comprador na Order:** `payer.first_name` / `last_name` (do nome do comprador, primeira palavra e o resto), `payer.identification` (`CPF` na PF, `CNPJ` na PJ, do `cart.metadata.buyer`) e `payer.phone` (`area_code` + `number`, do telefone do endereço de entrega, com o 55 do país tirado). Campo que falta ou não tem formato válido fica de fora, sem quebrar o pagamento.
- **Fatura:** `config.statement_descriptor` vem do perfil da loja.
- **3DS:** `config.online.transaction_security = { validation: "on_fraud_risk", liability_shift: "required" }` (escolha do controlador: 3DS só quando o MP vê risco, para atrapalhar menos a compra). O estado `action_required` já é tratado como Order aberta.
- **Item:** continua um item só com o total (a soma dos itens precisa bater com o total, e frete e faixas de atacado tornam a divisão arriscada). Ganha `description` com os produtos e quantidades (até 256 caracteres) e `category_id` do perfil.
- **Cliente com conta:** `additional_info["payer.registration_date"]` com a data de cadastro.
- **Perfil da loja:** bloco opcional `mercadoPago` com `statementDescriptor` (até 50), `itemTitle` e `categoryId` (padrão `others`). Sem o bloco: sem descrição na fatura e título `Pedido <storeName>`. Tira o "Pedido Yespack" fixo do código (loja nova não herda a marca).

## Como

O middleware `protectMercadoPagoSession`, que já lê o carrinho da coleção, monta os dados do comprador e a descrição dos itens e os põe no `data` da sessão (lista branca, como hoje). O provider valida o formato e repassa a `buildCheckoutOrder`. Os dados ficam no `data` da sessão para a Order recriada no `updatePayment` levar os mesmos dados; é o mesmo banco que já guarda o comprador no carrinho.

## Fora

SDK do MP, boleto, itens separados, `is_first_purchase_online` / `last_purchase`, Integrator ID.

## Aceite

Pedido de teste `APRO` aprovado na homologação, e a medição de qualidade no painel sem os dois obrigatórios pendentes.
