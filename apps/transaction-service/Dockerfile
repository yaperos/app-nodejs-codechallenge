# Built from the repository root (it needs the root lockfile and the event-contracts package):
#   docker build -f apps/transaction-service/Dockerfile --target <stage> .
#
# Stages:
#   build   -> compiles event-contracts, generates the Prisma client and compiles the service
#   test    -> runs the unit tests (the build fails if a test fails)
#   migrate -> applies the database migrations and exits
#   runtime -> production image: compiled code and production dependencies only

FROM node:26-alpine AS deps
WORKDIR /app
# Every workspace manifest is needed for `npm ci` to match the lockfile.
COPY package.json package-lock.json ./
COPY packages/event-contracts/package.json packages/event-contracts/
COPY apps/transaction-service/package.json apps/transaction-service/
COPY apps/anti-fraud-service/package.json apps/anti-fraud-service/
COPY e2e/package.json e2e/
COPY stress/package.json stress/
RUN npm ci --workspace apps/transaction-service --include-workspace-root --no-audit --no-fund

FROM deps AS build
COPY tsconfig.base.json jest.config.base.mjs ./
COPY packages/event-contracts packages/event-contracts
COPY apps/transaction-service apps/transaction-service
# `prisma generate` never connects to the database, but the Prisma config requires a URL.
RUN npm run build --workspace packages/event-contracts \
  && DATABASE_URL=postgresql://placeholder:placeholder@localhost:5432/placeholder \
     npm run prisma:generate --workspace apps/transaction-service \
  && npm run build --workspace apps/transaction-service

FROM build AS test
RUN npm test --workspace apps/transaction-service

FROM build AS migrate
USER node
WORKDIR /app/apps/transaction-service
CMD ["npx", "--no", "prisma", "migrate", "deploy"]

FROM node:26-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/event-contracts/package.json packages/event-contracts/
COPY apps/transaction-service/package.json apps/transaction-service/
COPY apps/anti-fraud-service/package.json apps/anti-fraud-service/
COPY e2e/package.json e2e/
COPY stress/package.json stress/
# Only what production code needs. Tooling that a runtime package lists as an optional or peer
# dependency (the Prisma CLI and Studio, TypeScript, React) is omitted too: npm marks it
# devOptional, so --omit=dev alone would keep it.
RUN npm ci --omit=dev --omit=optional --omit=peer --workspace apps/transaction-service \
     --include-workspace-root --no-audit --no-fund \
  && npm cache clean --force
COPY --from=build /app/packages/event-contracts/dist packages/event-contracts/dist
COPY --from=build /app/apps/transaction-service/dist apps/transaction-service/dist

USER node
WORKDIR /app/apps/transaction-service
EXPOSE 3000
CMD ["node", "dist/main.js"]
