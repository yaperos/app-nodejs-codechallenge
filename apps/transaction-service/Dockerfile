# Build from the repository root:
#   docker build -f apps/transaction-service/Dockerfile .
FROM node:26.14.0-alpine AS base
# Pinned pnpm installed with npm, so the image doesn't depend on corepack.
# Its install scripts are not needed to run it.
RUN npm install --global --ignore-scripts pnpm@12.26.0
WORKDIR /app
ENV CI=true

# Only the lockfile and the pnpm settings, so this layer stays cached until a dependency changes.
# pnpm-workspace.yaml carries the supply chain rules (release age, allowed builds).
FROM base AS deps
COPY pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm fetch
COPY package.json ./
RUN pnpm install --frozen-lockfile --offline

FROM deps AS build
COPY tsconfig.json nest-cli.json ./
COPY libs ./libs
COPY apps/transaction-service ./apps/transaction-service
RUN pnpm run build:transaction && pnpm prune --prod

# Only the compiled code and the production dependencies, run by the non-root node user.
FROM node:26.14.0-alpine AS runtime
# Local time in Lima for the container. Dates sent by the API, Kafka and the database
# keep their zone (ISO with Z, timestamptz), so this does not change them.
RUN apk add --no-cache tzdata
ENV NODE_ENV=production TZ=America/Lima
WORKDIR /app
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
USER node
EXPOSE 3000
CMD ["node", "dist/apps/transaction-service/src/main.js"]
