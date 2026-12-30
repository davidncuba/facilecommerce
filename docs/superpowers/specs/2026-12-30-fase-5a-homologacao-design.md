# Fase 5a: Homologação na AWS e na Vercel (design)

**Base:**
- `YESPACK_PROJETO.md`.
- O roadmap `docs/superpowers/plans/2026-12-28-roadmap-ate-producao.md`. Interessam a Fase 5, os itens "Deploy (Fase 5)" das partes 2b e 2c, o "Herdado da Fase 1" e o "Antes da produção" da 3b.
- As partes 3a e 3b, já em `main`.

## Intenção e o porquê

Hoje tudo roda só no computador do responsável. Para testar o pagamento no sandbox, o webhook do Mercado Pago precisa de um endereço público e fixo. A 3b usou um túnel temporário (cloudflared) só para isso. O frete (3c) e os e-mails (3d) também precisam ser testados num ambiente de verdade.

A 5a põe o sistema num ambiente de homologação:
- o backend e o admin na AWS;
- a loja na Vercel.

**Decisões do responsável (2026-12-30):**
- **Um ambiente só, sem custos extras.** O ambiente roda em homologação agora e vira a produção no lançamento (Fase 6). Não existe um segundo ambiente.
- **Custo aprovado:** cerca de US$ 35 por mês.
- **Domínio:** `yespack.com.br`, que já está na Cloudflare.
- **Divisão da Fase 5:** a 5a vem agora. A 5b vem antes do lançamento e cobre:
  - o procedimento "nova loja" (`infra/scripts/new-store`, `docs/stores.md`, a loja de teste numa EC2 temporária);
  - o Sentry e os logs estruturados sem dados pessoais;
  - o teste de restauração do backup;
  - o `docs/runbook.md` completo.
- **Endereços e segurança:** o responsável aprovou a proposta abaixo ("tudo certo").
- **Conta AWS própria, separada do FacilWork:** uma conta nova `facilecommerce` no AWS Organizations, criada pelo responsável. O motivo é que a conta compartilha coisas entre os dois projetos:
  - uma chave vazada alcançaria a conta inteira;
  - a reputação de envio do SES é da conta;
  - as cotas são da conta;
  - uma suspensão da conta derrubaria os dois;
  - a fatura sai misturada.

  A conta separada elimina tudo isso sem custo extra. O usuário `facilecommerce-deploy` criado antes na conta do FacilWork é apagado depois que o novo funcionar.
- **Token da Cloudflare com permissão de Access na conta Cloudflare:** o script cria também os aplicativos do Access, e a 5b reaproveita o mesmo script.
- **Vercel:** o plano pago do responsável, que já permite uso comercial. A loja continua lá depois do lançamento.

## Objetivos

**Endereços:**

| Endereço | Serve | Acesso |
|---|---|---|
| `api.yespack.com.br` | Backend Medusa: Store API, `/hooks/*` (webhook do Mercado Pago), `/health` | Aberto. Esse endereço não muda no lançamento. |
| `admin.yespack.com.br` | O mesmo backend, só o admin (`/app`, `/admin/*`, `/auth/*`) | Atrás do Cloudflare Access, só para os e-mails autorizados |
| `homolog.yespack.com.br` | A loja (Next.js na Vercel) | Atrás do Cloudflare Access até o lançamento |

- `yespack.com.br` e `www` não mudam nesta fase. Hoje respondem com 525, porque não há site na origem.

**Infraestrutura na AWS, criada pelo AWS CDK em TypeScript (`infra/cdk/`):**
- Conta AWS própria do e-commerce (`facilecommerce`, no AWS Organizations do responsável), região `us-east-1`.
- Tag `project=facilecommerce` em todos os recursos.
- O CDK roda com o perfil local `facilecommerce` (usuário `facilecommerce-deploy` da conta nova). Nunca com credenciais da conta do FacilWork, nem com os perfis `default` ou `admin` da máquina.
- O bootstrap do CDK usa o qualificador padrão. A conta é nova e só deste projeto.
- Os recursos:
  - **VPC própria** com sub-redes públicas e sub-redes isoladas para o banco. Sem NAT Gateway, por causa do custo.
  - **EC2 t4g.small** (arm64) numa sub-rede pública, com IP público e disco gp3 criptografado. Roda Docker com:
    - um proxy HTTPS;
    - o Redis;
    - o serviço Medusa da loja Yespack.

    O security group só aceita 443 vindo das faixas de IP da Cloudflare. Não há porta 22: o acesso é pelo SSM Session Manager.
  - **RDS Postgres db.t4g.micro**, com 20 GB gp3, criptografado e numa sub-rede isolada. Backup automático de 7 dias e proteção contra exclusão. Só aceita conexão do security group da EC2.
  - **S3** para os arquivos enviados pelo admin (fotos de produto). Hoje eles ficam no disco local e se perderiam a cada deploy.
  - **ECR** para a imagem do backend, com retenção das últimas 10 imagens.
  - **SSM Parameter Store** (SecureString) com os segredos, em `/facilecommerce/yespack/*`. Nada de segredo no Git nem no CDK.
  - **CloudWatch:**
    - os logs dos contêineres, com retenção de 14 dias;
    - alarmes para a EC2 (status check), o RDS (armazenamento livre e CPU) e o `/health` fora do ar;
    - os alarmes avisam por e-mail, num tópico SNS.
  - **Acesso do GitHub Actions por OIDC:** um papel que só o `main` do repositório `davidncuba/facilecommerce` pode assumir. Ele só pode enviar imagens ao ECR e mandar comandos SSM à instância com a tag do projeto. Não há chave AWS guardada no GitHub.

**Backend em produção:**
- Imagem Docker arm64, gerada a partir do `medusa build`.
- O perfil `stores/yespack/profile.json` vai copiado na imagem, e `STORE_PROFILE_PATH` é um caminho absoluto. Isso é herdado da Fase 1.
- A validação de ambiente não bloqueia o build da imagem. Também herdado da Fase 1.
- Roda com `NODE_ENV=production` e com as credenciais de **teste** do Mercado Pago (vendedor de teste, `APP_USR-`) até o lançamento.

**Deploy automático:**
- A cada push no `main` com o CI verde, o GitHub Actions:
  1. gera a imagem arm64 e a envia ao ECR com a tag do SHA;
  2. manda, por SSM, um comando à EC2;
  3. a EC2 lê os segredos do SSM, roda `medusa db:migrate` num contêiner de uso único e troca o serviço pela imagem nova;
  4. o deploy espera o `/health` responder.
- **Rollback:** o mesmo workflow, disparado à mão (`workflow_dispatch`) com o SHA de uma imagem anterior. O banco não volta: a migração precisa ser compatível com a versão anterior, ou o rollback é feito pela restauração do backup (5b).

**Loja na Vercel:**
- Um projeto ligado ao repositório, com a pasta `apps/store-yespack`, que faz deploy do `main` sozinho.
- As variáveis de ambiente ficam na Vercel:
  - `NEXT_PUBLIC_MEDUSA_BACKEND_URL=https://api.yespack.com.br`;
  - `NEXT_PUBLIC_BASE_URL=https://homolog.yespack.com.br`;
  - a publishable key;
  - `NEXT_PUBLIC_IMAGE_HOSTS` com o host do S3.
- A proteção da Vercel fica ligada nas URLs `*.vercel.app`, para que ninguém contorne o Access.

**Cloudflare:**
- Os registros DNS (proxy ligado) para os três endereços.
- Um certificado de origem da Cloudflare, usado pelo proxy da EC2, com SSL Full (strict) para esses endereços.
- Os aplicativos do Access para `admin` e `homolog`.
- Tudo por um script re-executável em `infra/scripts/`, que usa a API da Cloudflare.
- **O token da Cloudflare:**
  - permissões na zona `yespack.com.br`: DNS, SSL e certificados, regras de configuração (para o SSL Full (strict) só nesses três endereços) e Transform Rules (o cabeçalho secreto de origem, ver o plano);
  - permissões na conta Cloudflare: Access, aplicativos e políticas, e Access, provedores de identidade (o login por código enviado por e-mail).
- O responsável grava o token no SSM da conta nova (`/facilecommerce/cloudflare/api-token`, SecureString), digitando no próprio terminal.
- O script lê o token de lá, sem imprimi-lo. O token nunca entra no Git nem no chat.

**Mercado Pago:**
- O webhook passa a ser cadastrado em `https://api.yespack.com.br/hooks/payment/mercadopago_mercadopago`.
- `STORE_PUBLIC_URL=https://homolog.yespack.com.br`.
- O aceite da 3b (os oito itens da spec, mais as confirmações pendentes) é feito nesse ambiente, e o túnel deixa de ser usado.

**Itens herdados que entram na 5a:**
- **Fase 1:**
  - `NODE_ENV` obrigatório;
  - recusar CORS em forma de regex que aceite qualquer origem;
  - um job de CI que sobe `medusa start` a partir do build com `NODE_ENV=production`;
  - triagem do `pnpm audit` antes de ativar pagamentos;
  - um `seed:store` re-executável e seguro em produção, com busca por `metadata.profile_slug`.
- **Parte 2b:**
  - o proxy sobrescreve `X-Forwarded-For` com o IP real do cliente (`CF-Connecting-IP`), porque o limite de envios das Personalizadas usa o primeiro IP;
  - conferir o erro de local de estoque mal configurado.
- **Parte 2c:**
  - reindexar o `product` depois do primeiro `db:migrate`;
  - `NEXT_PUBLIC_IMAGE_HOSTS` definido;
  - a URL do backend nunca local.
- **3b (antes da produção, M8 e M9):**
  - no boot com `NODE_ENV=production`, recusar um `MERCADOPAGO_API_URL` diferente de `https://api.mercadopago.com`;
  - validar `STORE_PUBLIC_URL` como `https://`;
  - conferir que a região da Yespack não lista `pp_system_default`.

## Não objetivos (desta parte)

- Os itens da 5b listados acima.
- O SES e os e-mails. Ficam na 3d, que cria a identidade do domínio e os registros DKIM.
- Frete real (3c) e a integração com o FacilWork (Fase 4).
- Abrir a loja ao público, apontar `yespack.com.br` para a loja, credenciais reais, zerar o banco. Tudo isso é da Fase 6.
- Um segundo ambiente, alta disponibilidade, vários servidores, CDN para as fotos.
- O M7 da 3b (carga do job com Orders mortas). Continua no roadmap como "antes da produção".

## Anti-objetivos

- **Custo acima do aprovado:**
  - sem NAT Gateway, sem load balancer, sem RDS Multi-AZ, sem segundo ambiente;
  - qualquer recurso pago fora da lista acima precisa de aprovação.
- **Segredo no Git, no CDK, no log, na imagem Docker ou no GitHub:**
  - a imagem não leva `.env`;
  - os segredos chegam em tempo de execução, pelo SSM.
- **Usar a conta, as credenciais ou os recursos do FacilWork.** Nada da 5a é criado na conta do FacilWork.
- **O servidor aberto à internet sem a Cloudflare na frente**, ou com SSH aberto.
- **O admin ou a loja de teste acessíveis sem o login do Access.**
- **Cobrança real:** só credenciais de teste nesta fase.
- **Mudar `yespack.com.br` ou `www`.**

## Restrições

- **Ordem de criação:** a criação dos recursos na AWS e na Cloudflare, e a ligação da Vercel, só acontecem com o responsável ciente, um passo de cada vez. O custo já está aprovado. O `cdk deploy` mostra antes o que será criado.
- **Permissão provisória:** o usuário `facilecommerce-deploy`, na conta nova, tem AdministratorAccess só até o `cdk bootstrap`. Depois o responsável troca por uma política que permite:
  - assumir os papéis `cdk-hnb659fds-*` da conta;
  - ler o que o diagnóstico precisa (CloudWatch Logs, SSM `GetParameter` do token da Cloudflare, `ssm:StartSession` e `ssm:SendCommand` na instância do projeto).

  O plano traz essa política.
- **Memória:** a t4g.small tem 2 GB e roda o Medusa em modo `shared` (servidor e worker no mesmo processo), mais o Redis e o proxy. O Node recebe um limite de memória. Se faltar memória, a troca para t4g.medium (cerca de US$ 12 a mais por mês) precisa de aprovação.
- **O admin no próprio host:** o admin do Medusa é servido pelo backend em `/app` e chama a API na mesma origem. No host `api`, o proxy bloqueia `/app` e `/admin/*` (resposta 404). Assim o admin só é alcançável por `admin.yespack.com.br`, que passa pelo Access.
- **CORS e cookies:**
  - `STORE_CORS=https://homolog.yespack.com.br`;
  - `ADMIN_CORS=https://admin.yespack.com.br`;
  - `AUTH_CORS` com os dois.
- **As faixas de IP da Cloudflare** ficam numa lista no CDK, com a fonte (`https://www.cloudflare.com/ips/`) anotada. Atualizar essa lista é um passo do runbook.
- **Usuário do admin em produção:** o primeiro é criado por comando no servidor (`medusa user`), via SSM. A senha é digitada pelo responsável e não passa pelo chat.
- **Seed:** o `seed:store` cria a região, o canal de vendas, a publishable key e a "Entrega de teste [FICTÍCIO]", que é necessária até a 3c. Também liga o Mercado Pago à região e tira o `pp_system_default`, porque `NODE_ENV=production`.
- **Dados de demonstração:** os produtos fictícios do `seed:demo` podem ser carregados para a homologação. O banco é zerado na Fase 6.
- **Só AWS e Cloudflare:** nenhum dado real (catálogo, estoque, clientes) é importado nesta fase.

## Abordagens consideradas

1. **EC2 + Docker Compose + RDS, criados pelo CDK, com deploy por GitHub Actions e SSM (escolhida).** É o que o roadmap fixou. Cabe no custo aprovado, não precisa de NAT nem de load balancer, e a mesma estrutura recebe as próximas lojas (5b, "nova loja") com um serviço a mais no compose.
2. **ECS Fargate com load balancer.** Deploy mais gerenciado, mas o load balancer, a tarefa sempre ligada e o NAT (ou endpoints de VPC) passam do custo aprovado.
3. **Lightsail (servidor e banco gerenciados).** Custo parecido, mas fica fora do CDK e do IAM da conta, e o procedimento "nova loja" teria outro formato. O roadmap já escolheu EC2 + RDS.

## Escolhas de implementação (chamadas do autor do design)

- **Proxy:** Caddy, com o certificado de origem da Cloudflare (guardado no SSM e gravado na EC2 com permissão 600). O Caddy:
  - sobrescreve `X-Forwarded-For` com `CF-Connecting-IP`;
  - bloqueia `/app` e `/admin` no host `api`;
  - encaminha `admin` só para `/app`, `/admin/*` e `/auth/*`.
- **Na EC2:** um script de deploy em `/opt/facilecommerce/`, instalado pelo user data da EC2 e atualizado pelo deploy. Ele:
  - lê os parâmetros do SSM e grava `/etc/facilecommerce/yespack.env` (root, 600);
  - faz login no ECR e baixa a imagem;
  - roda a migração;
  - sobe o serviço e espera o `/health`.
- **Fotos:** o módulo de arquivos do Medusa com o provider S3.
  - Em produção, o bucket só aceita leitura pública dos objetos enviados (sem listagem). Gravar só pelo papel da EC2.
  - Fora de produção, continua o disco local.
- **Logs:** o driver `awslogs` do Docker manda os logs ao CloudWatch. Logs estruturados e sem dados pessoais ficam para a 5b.
- **CI:** o deploy é um job novo no workflow, que depende do job `ci` e só roda em push no `main`.
  - A imagem arm64 é gerada no executor ARM grátis do GitHub (`ubuntu-24.04-arm`), que vale porque o repositório é público.
  - Isso também é motivo para nunca escrever segredo no log do Actions.
- **Fotos no S3:** não há bloqueio de acesso público no nível da conta. O bucket desliga o próprio bloqueio só para a política de leitura dos objetos.
- **Vercel:** o deploy é o da integração com o GitHub. A loja e o backend sobem cada um no seu ritmo. Em homologação, essa diferença de alguns minutos não importa.

## O que fica para o construtor

- A estrutura das stacks do CDK.
- Os nomes dos recursos, sempre com o prefixo `facilecommerce`.
- O formato do script de deploy e do Caddyfile.
- Os testes:
  - snapshot ou asserções das stacks;
  - testes das validações de ambiente;
  - o job de CI que sobe `medusa start`.
- A sequência exata do primeiro deploy, que deve ficar documentada num `docs/operacao/homologacao.md` curto. O runbook completo é da 5b.

## Aceite da 5a

1. `https://api.yespack.com.br/health` responde 200. `/app` e `/admin` em `api` respondem 404.
2. **O login do Access aparece:**
   - `https://admin.yespack.com.br` mostra o login antes do admin, e um e-mail não autorizado não entra;
   - `https://homolog.yespack.com.br` também mostra o login, antes da loja.
3. **A porta 443 da EC2 recusa acesso direto de fora da Cloudflare** e não há porta 22 aberta.
4. **Deploy e rollback:** um push no `main` com CI verde atualiza o backend sozinho, e o rollback pelo `workflow_dispatch` volta à imagem anterior.
5. **Foto enviada pelo admin:** a foto vai para o S3, aparece na loja e sobrevive a um deploy.
6. **Nenhum segredo no repositório, na imagem nem nos logs do GitHub Actions.**
7. **O custo previsto no AWS Pricing Calculator fica perto dos US$ 35 por mês aprovados.**
8. **Aceite da 3b no sandbox** (os oito itens da spec da 3b), com o webhook chegando em `api.yespack.com.br`.

## 🛑 Do responsável

- Criar a conta AWS `facilecommerce` no AWS Organizations, com MFA no root. Recriar nela o usuário `facilecommerce-deploy` e o perfil local `facilecommerce`. Depois, apagar o usuário antigo na conta do FacilWork.
- O token da Cloudflare (permissões acima), gravado no SSM da conta nova.
- Os e-mails autorizados no Access.
- O e-mail que recebe os alarmes.
- A ligação da Vercel ao GitHub (login na Vercel).
- A troca da permissão do `facilecommerce-deploy` depois do bootstrap.
- O token do vendedor de teste e o segredo do webhook do Mercado Pago, gravados no SSM.
- O cadastro do webhook no painel do Mercado Pago.
