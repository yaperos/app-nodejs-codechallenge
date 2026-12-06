# Yape Code Challenge — Solution

Two NestJS services communicate with each other through Kafka:

- `transaction-service` exposes the REST API, stores transactions in PostgreSQL as `pending`, and applies the antifraud decision when it arrives.
- `antifraud-service` consumes new transactions and rejects values greater than `1000`.

The source folders are `transactions-service/` and `anti-fraud-service/`; their Compose service names are `transaction-service` and `antifraud-service`.

## How to run

Requirements: Docker with Compose.

```bash
docker compose up -d --build
```

Check startup with `docker compose ps`. Kafka can take a little while to become healthy. The API is at `http://localhost:3000`; Swagger is at `http://localhost:3000/docs`.

PostgreSQL runs `database/init/001-schema.sql` when it initializes a new data volume. If you already have a `postgres_data` volume from an earlier version, Docker will not rerun initialization scripts; apply the SQL once with:

```bash
docker compose exec -T postgres psql -v ON_ERROR_STOP=1 -U postgres -d transactions < database/init/001-schema.sql
```

To watch the applications:

```bash
docker compose logs -f transaction-service antifraud-service
```

Stop the stack with `docker compose down`. PostgreSQL data remains in the `postgres_data` volume.

## Trying it out

```bash
curl -X POST http://localhost:3000/transactions \
  -H 'content-type: application/json' \
  -d '{
    "accountExternalIdDebit": "11111111-1111-4111-8111-111111111111",
    "accountExternalIdCredit": "22222222-2222-4222-8222-222222222222",
    "tranferTypeId": 1,
    "value": 120
  }'
```

The API returns `201 Created` with the transaction initially in `pending`. Use its `transactionExternalId` to retrieve it:

```bash
curl http://localhost:3000/transactions/<transactionExternalId>
```

Antifraud processing is asynchronous, so a GET may briefly show `pending` before it changes to `approved` or `rejected`.

Cases to try:

- `value: 1000` is approved; `1000.01` is rejected.
- Invalid account UUIDs, unsupported transfer type IDs, non-positive values, and values with more than two decimal places are rejected by request validation.
- Unknown JSON properties are stripped by the validation pipe; they do not currently return `400`.
- An unknown transaction ID returns `404`.

## Architecture

```mermaid
flowchart LR
    Client -- "POST / GET" --> T[transaction-service]
    T -- "transaction + outbox in one DB transaction" --> DB[(PostgreSQL)]
    T -- "outbox relay" --> K1[[transaction.created]]
    K1 --> AF[antifraud-service]
    AF -- "approved / rejected" --> K2[[transaction.status-updated]]
    K2 --> T
    T -- "update only while pending" --> DB
    T -- "cache final states" --> R[(Redis)]
    T -- "GET cache hit" --> R
    T -- "GET cache miss" --> DB
```

### Design decisions

**Transactional Outbox.** PostgreSQL cannot atomically commit a row and publish to Kafka. The transaction and its `transaction.created` record are written to the database in one transaction; a background relay publishes pending records in batches. The relay uses `FOR UPDATE SKIP LOCKED` so concurrent relay instances can claim different rows.

**Asynchronous validation.** The POST does not wait for Kafka or antifraud processing. It returns a pending transaction while Kafka carries the work between services.

**At-least-once delivery and guarded updates.** An event may be delivered more than once. The status update only applies when the database row is still `pending`, so duplicate or late decisions cannot change an already final status.

**Partitioning and ordering.** Both Kafka topics use three partitions by default. Producers use `transactionExternalId` as the message key, keeping events for a transaction on the same partition. Kafka creates topics automatically; there is no `kafka-init` container.

**Lightweight ports and adapters.** Application use cases depend on repository and publisher interfaces. TypeORM and Kafka adapters implement those boundaries. Anti-Fraud applies its rule in a domain function and does not access PostgreSQL.

**Redis cache-aside.** Redis caches only `approved` and `rejected` transactions for one hour. `pending` records are never cached. GET checks Redis first, then PostgreSQL on a miss; a final database result is added to Redis. When Kafka updates a status, the service commits PostgreSQL first and then writes the final state to Redis. Redis errors are logged and treated as cache misses, so PostgreSQL remains the source of truth.

## About the API contract

The request follows the challenge contract, including the spelling `tranferTypeId`:

```json
{
  "accountExternalIdDebit": "Guid",
  "accountExternalIdCredit": "Guid",
  "tranferTypeId": 1,
  "value": 120
}
```

The response includes `transactionExternalId`, `transactionType.name`, `transactionStatus.name`, `value`, and `createdAt`. `transactionType.name` is assigned by the transaction service based on `tranferTypeId`.

There is no `Idempotency-Key` support yet; retrying a POST creates a new transaction. Adding an idempotency-key table and request-body comparison would be a useful extension.

## Storage and high volume

PostgreSQL is the source of truth. The transaction amount is stored as `numeric(12,2)`; the current Kafka event represents it as a JSON number. For stricter monetary precision across services, the event could carry integer cents or a decimal string.

Redis can reduce repeated PostgreSQL reads for final states, but it does not replace PostgreSQL. This implementation has not been load-tested, so it makes no throughput or latency claims. Cache TTL is controlled by `REDIS_TTL_SECONDS` (default `3600`).

The transaction service currently has no DLQ. Malformed antifraud messages are logged and skipped; adding a DLQ and retry/backoff policy would be a useful production improvement. The outbox also has no cleanup job for old published rows.

## Tests

Run unit tests for both services:

```bash
npm test
```

The current suite covers transaction use cases, the antifraud rule, and status publishing through a mocked port. There are no E2E or load tests in this repository.

## Project structure

```text
transactions-service/
  src/application/       use cases, ports, event contracts
  src/domain/            transaction model and statuses
  src/adapters/          TypeORM and Kafka adapters
  src/transactions/      HTTP controller, DTO, TypeORM entities
  src/kafka/              Outbox relay and status consumer
anti-fraud-service/
  src/domain/             antifraud rule
  src/application/        validation use case and publisher port
  src/adapters/           Kafka publisher
  src/anti-fraud/         Kafka consumer
```

## Environment and deployment notes

Compose passes container-specific settings from each service's `.env.docker`. Inside Docker, PostgreSQL is addressed as `postgres:5432`, Kafka as `kafka:29092`, and Redis as `redis:6379`. For running Nest directly on the host, copy each `.env.example` to `.env`; those examples use `localhost`.

The transaction service uses the SQL schema bootstrap at `database/init/001-schema.sql`; TypeORM synchronization is disabled. For production schema evolution, convert this bootstrap into versioned migrations and run them as a deployment step.
