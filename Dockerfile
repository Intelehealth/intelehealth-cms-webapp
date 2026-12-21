# Build stage: compile TypeScript and bundle Vite frontend
FROM node:24-slim@sha256:f3690d9da7fcdea20facb2f14f08cbd0f6e442164d8b4bae44f11e850597b48f AS builder

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

ARG BASE_PATH=/dprfrm
ENV BASE_PATH=${BASE_PATH}

COPY index.html tsconfig.json tsconfig.app.json tsconfig.node.json vite.config.ts ./
COPY public ./public
COPY src ./src

RUN npm run build

# Runtime stage: Express server serving /api and static dist/
FROM node:24-slim@sha256:f3690d9da7fcdea20facb2f14f08cbd0f6e442164d8b4bae44f11e850597b48f AS runner

WORKDIR /app

ARG BASE_PATH=/dprfrm
ENV NODE_ENV=production
ENV PORT=8080
ENV BASE_PATH=${BASE_PATH}

COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

# The whole folder: index.js imports its sibling modules. Tests and server/.env
# are kept out by .dockerignore.
COPY server ./server
COPY --from=builder /app/dist ./dist

USER node

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 8080) + '/healthz').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "server/index.js"]
