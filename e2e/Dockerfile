# End-to-end tests. Built from the repository root:
#   docker compose --profile test run --rm --build e2e-tests
FROM node:26-alpine

WORKDIR /app

# Every workspace manifest is needed for `npm ci` to match the lockfile.
COPY package.json package-lock.json ./
COPY packages/event-contracts/package.json packages/event-contracts/
COPY apps/transaction-service/package.json apps/transaction-service/
COPY apps/anti-fraud-service/package.json apps/anti-fraud-service/
COPY e2e/package.json e2e/
COPY stress/package.json stress/
RUN npm ci --workspace e2e --include-workspace-root --no-audit --no-fund

COPY tsconfig.base.json jest.config.base.mjs ./
COPY e2e e2e

USER node
WORKDIR /app/e2e
CMD ["npm", "test"]
