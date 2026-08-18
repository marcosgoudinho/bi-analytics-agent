# syntax=docker/dockerfile:1

# =============================================================================
# Estagio 1 — deps: dependencias completas (prod + dev) para poder compilar.
# =============================================================================
FROM node:22-alpine AS deps
WORKDIR /app

# Copiamos so os manifests antes do codigo: enquanto package*.json nao mudarem,
# o Docker reaproveita a camada de npm ci mesmo que o src inteiro mude.
COPY package.json package-lock.json ./
RUN npm ci

# =============================================================================
# Estagio 2 — build: transpila TypeScript -> JavaScript em /app/dist.
# =============================================================================
FROM node:22-alpine AS build
WORKDIR /app

COPY --from=deps /app/node_modules ./node_modules
COPY package.json package-lock.json tsconfig.json ./
COPY src ./src
COPY scripts ./scripts

RUN npm run build

# =============================================================================
# Estagio 3 — prod-deps: node_modules apenas de producao (sem tsx, tsc, @types).
# =============================================================================
FROM node:22-alpine AS prod-deps
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

# =============================================================================
# Estagio 4 — runtime: imagem final. So JS compilado + deps de producao.
# =============================================================================
FROM node:22-alpine AS runtime
WORKDIR /app

ENV NODE_ENV=production \
    PORT=3000

COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=build     /app/dist         ./dist
COPY package.json ./
# sql/ e usado pelo script db:setup (dist/scripts/setup-db.js le ../sql/schema.sql).
COPY sql ./sql

# O usuario "node" (uid 1000) ja existe na imagem oficial. Rodar sem root limita
# o estrago caso a aplicacao seja comprometida.
USER node

EXPOSE 3000

# Le /saude, que por sua vez faz SELECT 1 no Postgres — logo o healthcheck
# cobre app + banco. fetch() e global no Node 18+.
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/saude').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

# rootDir do tsconfig e ".", entao o entrypoint compilado fica em dist/src/.
CMD ["node", "dist/src/index.js"]
