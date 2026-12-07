# Stress tests. Built from the repository root:
#   npm run test:stress
#   docker compose --profile stress run --rm --build -e STRESS_TRANSACTIONS=500 stress-tests
FROM node:26-alpine

WORKDIR /app

# Every workspace manifest is needed for `npm ci` to match the lockfile.
COPY package.json package-lock.json ./
COPY packages/event-contracts/package.json packages/event-contracts/
COPY apps/transaction-service/package.json apps/transaction-service/
COPY apps/anti-fraud-service/package.json apps/anti-fraud-service/
COPY e2e/package.json e2e/
COPY stress/package.json stress/
RUN npm ci --workspace stress --include-workspace-root --no-audit --no-fund

COPY tsconfig.base.json ./
COPY packages/event-contracts packages/event-contracts
COPY stress stress
RUN npm run build --workspace packages/event-contracts && npm run build --workspace stress

USER node
WORKDIR /app/stress
CMD ["node", "dist/run.js"]
