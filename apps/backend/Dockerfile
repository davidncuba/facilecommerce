# syntax=docker/dockerfile:1
# Imagem do backend. O contexto é a raiz do repositório:
#   docker build -f apps/backend/Dockerfile .

# A mesma versão do .nvmrc.
ARG NODE_VERSION=22.23.4

FROM node:${NODE_VERSION}-bookworm-slim AS manifests
# A versão do pnpm vem de "packageManager" no package.json.
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN corepack enable
WORKDIR /repo
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
COPY apps/backend/package.json apps/backend/
COPY packages/observability/package.json packages/observability/

# Dependências de produção, nas versões do pnpm-lock.yaml e na arquitetura da
# imagem. O node-linker hoisted gera um node_modules comum, copiável para /app.
FROM manifests AS prod-deps
RUN pnpm install --frozen-lockfile --prod --config.node-linker=hoisted \
      --filter @facilecommerce/backend... \
 && find . -name '.env*' -prune -exec rm -rf {} +

# A saída do build é só JavaScript, então ele roda na plataforma de quem
# constrói, sem emulação. `--platform` não vale para um FROM de outro estágio,
# por isso a preparação se repete aqui.
FROM --platform=$BUILDPLATFORM node:${NODE_VERSION}-bookworm-slim AS build
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN corepack enable
WORKDIR /repo
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
COPY apps/backend/package.json apps/backend/
COPY packages/observability/package.json packages/observability/
COPY infra/stores/package.json infra/stores/
RUN pnpm install --frozen-lockfile --filter @facilecommerce/backend... \
      --filter @facilecommerce/infra-stores...
# O backend roda compilado: o pacote do workspace entra já em JavaScript.
COPY packages/observability/package.json packages/observability/tsconfig.json \
     packages/observability/tsconfig.build.json packages/observability/
COPY packages/observability/src packages/observability/src
RUN pnpm --filter @facilecommerce/observability build
COPY apps/backend apps/backend
COPY infra/stores infra/stores
COPY stores stores
# compose.yml, Caddyfile, stores.tsv e <slug>.host.env, a partir de stores/*/deploy.json.
RUN pnpm --filter @facilecommerce/infra-stores generate \
      --stores /repo/stores --out /repo/host-gen
# Valores de exemplo, só para o medusa-config carregar durante o build.
# FACILE_BUILD pula as exigências de produção e não pode virar ENV.
RUN cd apps/backend && \
    FACILE_BUILD=1 \
    NODE_ENV=production \
    STORE_SLUG=yespack \
    STORE_PROFILE_PATH=/repo/stores/yespack/profile.json \
    DATABASE_URL=postgres://build:build@localhost:5432/build \
    JWT_SECRET=build-placeholder \
    COOKIE_SECRET=build-placeholder \
    STORE_CORS=https://build.example \
    ADMIN_CORS=https://build.example \
    AUTH_CORS=https://build.example \
    MERCADOPAGO_ACCESS_TOKEN=build-placeholder \
    MERCADOPAGO_WEBHOOK_SECRET=build-placeholder \
    STORE_PUBLIC_URL=https://build.example \
    MEDUSA_DISABLE_TELEMETRY=true \
    pnpm exec medusa build

FROM node:${NODE_VERSION}-bookworm-slim
# STORE_PROFILE_PATH vem do <slug>.env de cada loja.
ENV NODE_ENV=production \
    MEDUSA_DISABLE_TELEMETRY=true
WORKDIR /app
COPY --from=prod-deps /repo/node_modules ./node_modules
# O pnpm não põe o pacote do workspace no node_modules da raiz: ele entra
# aqui, já compilado (não tem dependências de produção).
COPY --from=build /repo/packages/observability/package.json ./node_modules/@facilecommerce/observability/
COPY --from=build /repo/packages/observability/dist ./node_modules/@facilecommerce/observability/dist
COPY --from=build /repo/apps/backend/.medusa/server ./
COPY stores /app/stores
COPY infra/host /opt/facile-host
COPY --from=build /repo/host-gen/ /opt/facile-host/
# Com files "local", o Medusa grava os envios em <cwd>/static; /app é do root.
RUN mkdir -p /app/static && chown node:node /app/static
USER node
EXPOSE 9000
CMD ["npx", "medusa", "start"]
