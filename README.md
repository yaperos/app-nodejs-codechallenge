# Yape Code Challenge

Solution to the Yape technical challenge: a system of **financial transactions evaluated by an anti-fraud service**, built as two Node.js (NestJS) microservices that communicate through Kafka events.

The design focuses on what matters most in a payment system: **never losing or duplicating a transaction**, responding fast under a **high volume of simultaneous writes and reads**, and being able to **scale horizontally** as demand grows. Everything runs and is tested with Docker, and every relevant design decision is backed by automated tests and load measurements.

**Contents:**

1. [Context](#1-context): the problem and the project's considerations.
2. [Technologies](#2-technologies): the stack, how to run it, and the system's architecture and flow.
3. [Scenarios and technical decisions](#3-scenarios-and-technical-decisions): expected failures and delays, and how they are handled.
4. [Future improvements](#4-future-improvements).

---

## 1. Context

Every time a financial transaction is created, an **anti-fraud microservice** must validate it and reply with an event that updates the transaction's status. The statuses are `pending`, `approved` and `rejected`, and every transaction with a value **greater than 1000** is rejected.

Two resources are required:

- **Create a transaction**, with this input contract:

  ```json
  {
    "accountExternalIdDebit": "Guid",
    "accountExternalIdCredit": "Guid",
    "tranferTypeId": 1,
    "value": 120
  }
  ```

- **Retrieve a transaction**, with this output contract:

  ```json
  {
    "transactionExternalId": "Guid",
    "transactionType": { "name": "" },
    "transactionStatus": { "name": "" },
    "value": 120,
    "createdAt": "Date"
  }
  ```

### Considerations

- **The focus is the anti-fraud process.** Transactions arrive **already validated** by the system that originates them, so the project does not repeat business rules on the input. It only checks what it needs to store them correctly: that the identifiers have the expected format, that the amount fits in the database and that the transaction type exists.
- **Two independent microservices,** one for transactions and one for anti-fraud. Each has **its own database**, and they communicate **only through events**, never by calling each other directly. So if the anti-fraud service is slow or down, creating transactions is not affected.
- **GraphQL API** with one operation to create and one to retrieve. The contract is kept exactly as given, including the field name `tranferTypeId`.
- **Statuses:** a transaction starts as `pending` and moves to `approved` or `rejected`. A final status **never changes again**, and the model allows adding new statuses later.
- **Anti-fraud evaluation and decision:** the anti-fraud service evaluates each transaction against its rules and issues a **decision**: approve it or reject it. It does not modify the transaction: transaction-service, which owns it, translates that decision into the status `approved` or `rejected`. This way each service is responsible only for its own data.
- **Anti-fraud rule, strictly greater than 1000:** `1000.00` is approved and `1000.01` is rejected. New rules can be added without touching the existing ones, and each decision is recorded with its reason and the rules version that made it, so it can be audited.
- **Accounts:** they are references to accounts in **other systems**. This service does not manage them, so it does not check whether they exist or their balance.
- **Exact money:** the amount is always handled as an exact decimal, never as a floating-point number, so no cents are lost.
- **Transaction type:** a catalog with a single type, `Transferencia`.
- **Client retries:** if a client resends the same request (for example, after a network timeout), it can identify it with an idempotency key so that a second transaction is not created.
- **Query pattern:** transactions are **not always queried**. When they are, it is usually **repeatedly while they are `pending`**, waiting for the decision.
- **Scale:** the system can **grow by adding instances** to handle a high volume of concurrent writes and reads.
- **Kafka may be unavailable for minutes:** no event may be lost, and the recovery must not cause a flood of duplicates.
- **"At least once" delivery:** any event may arrive more than once in unexpected cases, so **every consumer must tolerate duplicates** without side effects.
- **Out of scope:** authentication and authorization, multiple currencies (a single implicit currency), other transaction types and pagination.

---

## 2. Technologies

| Component | Technology | What it is used for |
|---|---|---|
| Language and runtime | TypeScript 6 · Node.js 26 | Strict typing across the whole codebase |
| Framework | NestJS 12 | Modular structure and dependency injection |
| API | GraphQL (Apollo Server 5) | Creating and retrieving transactions |
| Database | PostgreSQL 17 with Prisma 7 | Source of truth, one database per service |
| Messaging | Apache Kafka 3.9 | Asynchronous communication between the services |
| Cache | Redis 8.2 | Absorbing repeated queries |
| Local load balancer | Traefik 3.8 | Spreading traffic across several instances |
| Tests | Jest 30 · Testcontainers | Unit, integration, end-to-end and stress tests |

### How to run it

Only **Docker** is needed: everything runs in containers, tests included, and nothing is built on the host machine.

| Action | Command |
|---|---|
| Start everything | `docker compose up -d --build --wait` |
| Explore the API | Open http://localhost:3000/graphql (Apollo Sandbox) |
| Unit tests | `npm run test:docker` |
| Integration tests (with real PostgreSQL, Kafka and Redis) | `npm run test:integration` |
| End-to-end tests (the whole system) | `npm run test:e2e` |
| Stress test (10,000 transactions) | `npm run test:stress` |
| Scale | `docker compose up -d --scale transaction-service=3 --scale anti-fraud-service=3` |
| Stop and delete the data | `docker compose down -v` |

The `npm run …` shortcuts only launch Docker commands (they are the `scripts` in `package.json`). Without npm, the equivalent Docker command can be run directly.

The stress test does not only measure speed: when it finishes, it checks against the databases, Kafka and Redis that no transaction was lost or duplicated.

### Architecture and flow

The system has two services with separate responsibilities:

- **transaction-service:**
  - exposes the API;
  - stores the transactions;
  - publishes the event of each created transaction;
  - applies the anti-fraud decisions;
  - serves queries with the help of a cache.
- **anti-fraud-service:**
  - listens for new transactions and evaluates its rules;
  - stores each decision with its reason;
  - publishes the result.

It does not expose any public API.

Neither service knows the other's database: the only thing they share is the **event contract**.

#### Flow of a transaction

```mermaid
sequenceDiagram
    participant C as Client
    participant T as transaction-service
    participant DB as PostgreSQL
    participant K as Kafka
    participant A as anti-fraud-service
    C->>T: creates the transaction
    T->>DB: stores the transaction and its event together
    T-->>C: replies pending without waiting for Kafka
    T->>K: publishes transaction created
    K->>A: delivers the event
    A->>A: evaluates the rules and stores the decision
    A->>K: publishes the decision
    K->>T: delivers the decision
    T->>DB: pending becomes approved or rejected
```

1. **The client creates the transaction.** The service stores it as `pending` and, **in the same database operation**, also stores the event to be published. Either both are stored or neither is: a transaction never exists without its event.
2. **It replies right away.** The client gets the transaction as `pending` without waiting for Kafka or the anti-fraud service, so the response does not depend on other systems.
3. **The event goes to Kafka in the background,** grouped with those of other requests to save round trips. If Kafka is unavailable, the event waits safely stored and a backup process publishes it later.
4. **The anti-fraud service evaluates the transaction.** It applies its rules, stores the decision and publishes it. If it receives the same transaction twice, it does not evaluate it again: it resends the decision it already made.
5. **transaction-service applies the decision.** It changes the status **only if the transaction is still `pending`**: a repeated or late decision has no effect. If the transaction was cached, it updates the cache.
6. **The client queries.** The answer comes from the cache when it is available, and from the database when it is not.

#### Production architecture

```mermaid
flowchart LR
    client(["Clients"]) --> lb["Load balancer"]
    lb --> api["transaction-service<br/>N instances"]
    api --> redis[("Redis<br/>read cache")]
    api --> txdb[("PostgreSQL<br/>transactions")]
    api -- "transaction created" --> kafka{{"Kafka<br/>partitioned topics"}}
    kafka -- "transaction created" --> af["anti-fraud-service<br/>N instances"]
    af --> afdb[("PostgreSQL<br/>decisions")]
    af -- "decision" --> kafka
    kafka -- "decision" --> api
```

- **The same Docker images work locally and in the cloud.** Locally, Traefik spreads the traffic; in production, the platform's load balancer does.
- **Ready for an orchestrator such as Kubernetes:** each service reports separately whether it is alive and whether it is ready to receive traffic, and database migrations run only once, before the instances start.
- **Managed services:** Kafka, PostgreSQL and Redis can be a cloud provider's; the secure connection to Kafka is already enabled through configuration.

**Why it scales:**

- **The services keep no state of their own:** instances can be added without coordinating them.
- **The API grows by adding instances** behind the load balancer.
- **Processing grows by partitions:** Kafka splits the events into partitions and each instance takes a share, so more instances process more in parallel.
- **Kafka absorbs peaks:** if more transactions arrive than can be evaluated, they wait in Kafka. The decision takes longer, but none is rejected or lost.

**Code organization.** Each service follows a **hexagonal architecture**: the business rules are isolated from the database, Kafka and Redis, which plug in through interfaces. This way the logic is tested without infrastructure, and changing a technology does not require touching the business logic.

---

## 3. Scenarios and technical decisions

### 3.1 High volume of simultaneous writes and reads

**The problem.** In a payment system, thousands of transactions are created per second while clients check their status again and again, waiting for the anti-fraud decision. If writes and reads compete for the same resources (the same row, the same connections, the same locks), the system degrades exactly when demand is highest.

**The strategy: separate the write path from the read path.** Writes go to the database and Kafka, and reads are mostly served from Redis. Each path is optimized for its own job and one does not slow down the other.

**Write path: database + partitioned Kafka**

- **Each request does the bare minimum.** It stores the transaction together with its event in a single operation (*Transactional Outbox* pattern) and replies. Everything else (publishing, evaluating, updating) happens in the background. So the response time does not depend on Kafka or the anti-fraud service, and there can never be a stored transaction without its event, or an event without its transaction.
- **Events are published in batches.** Instead of one trip to Kafka per transaction, the events of many requests are grouped for a few milliseconds and sent together. The higher the load, the bigger the batches and the lower the cost per transaction. A backup process publishes anything left pending, and several instances can share that work without duplicating it.
- **Kafka splits the work into partitions.** Events are distributed by transaction identifier, so:
  - the events of the same transaction always arrive in order;
  - different transactions are processed in parallel.

  To process more, just add partitions and instances.
- **Writing to the database is cheap.**
  - **Time-ordered identifiers** (UUIDv7): each new transaction is added at the end of the index without scattering it. With random identifiers, each insert would land at a different point of the index and fragment it.
  - **Only the necessary indexes:** one index added early on was removed after measuring that no query used it and that it made every write 17% more expensive.
- **No locks between requests.** The status change is applied with a single statement that only acts if the transaction is still `pending`. There is no need to read before writing or to lock rows, and a repeated decision simply changes nothing.
- **Nothing waits forever.** Every database connection has time limits for queries, locks and open transactions. In an abnormal situation the system fails fast instead of piling up connections until it collapses.

**Read path: Redis**

- **Only what someone queries is cached.** No memory is spent on transactions nobody will look at.
- **How long an entry lives depends on the status.** A `pending` transaction is kept for a few seconds, because it is about to change. A final one is kept for an hour, because it will not change again. So a query never shows outdated data for more than a few seconds.
- **The cache never moves a status backwards:** a read can never overwrite a newer status already written by the process that applies the anti-fraud decisions.
- **Protection against query floods:** if hundreds of requests ask at the same time for the same transaction and it is not cached, **a single** database read is made and they all share the result.
- **Database reads are minimal:** when the database is needed, the lookup goes straight to the identifier, and the type and status names are kept in memory.
- **Redis is not essential:** if it goes down, queries are served from the database without added delays. The system keeps working, only with more load on the database.
- **Limited batch queries:** up to 50 transactions can be queried in one request, and a bigger query is rejected before it runs, so no one can hog the system's resources.

**Reads and writes on the same transaction.** Each transaction is written **only twice** (when it is created and when the anti-fraud decision arrives) and read many times. Reads go to the cache and never block writes, and when the decision arrives the cache is updated for whoever was waiting for it.

**Evidence.** A test of 10,000 transactions with 100 simultaneous requests, on a single 8-core machine where the services, the databases, Kafka and the load generator itself all compete:

| Instances (API × anti-fraud) | Transactions created per second | Time until all 10,000 have a final status |
|---|---|---|
| 1 × 1 | 224 | 105 s |
| **3 × 1** | **409** | **74 s** |
| 3 × 1, removing one instance under full load | 382 | 73 s |

- **Correctness:** in every case, 0 transactions lost, a single decision per transaction, every status as expected and 0 errors, even when removing an instance under full load.
- **Why the anti-fraud service is not scaled in this test:** on this machine it is not the bottleneck; extra instances would only compete for the same CPU. In the cloud, each component scales separately.
- **Logs:** the level of detail is configurable. With a less detailed level, the full processing was 11% faster.

**How it grows in production:**
- more partitions and instances;
- autoscaling the API by CPU usage;
- autoscaling the consumers by pending events in Kafka;
- a connection pooler for PostgreSQL when there are many instances.

### 3.2 Other expected failures and delays

**Kafka down or slow.** Transactions keep being created normally. Their events stay stored in the database and are published when Kafka is back, with retries spaced further and further apart so as not to overload it. Since Kafka does not affect whether the service is "ready", the load balancer does not take it out of rotation. Verified: with Kafka stopped, the API kept responding in 11–56 ms and nothing was lost.

**Duplicate events.** Kafka guarantees that an event arrives *at least once*, not *exactly once*. That is why every step tolerates repetition:
- the anti-fraud service stores a single decision per transaction, and on a duplicate it resends the one it already made;
- transaction-service only changes the status if it is still `pending`.

The practical result is the same as processing each event exactly once.

**Messages that cannot be processed.** Three cases are told apart, because handling them the same way would come at a cost:
- **Malformed message:** it goes straight to a separate queue (DLQ) with the information needed to diagnose it, without holding up the rest.
- **An error that always repeats the same way** (for example, data the database rejects): it is retried a few times and then goes to the DLQ, so a single message does not block every transaction behind it.
- **Infrastructure failure** (database or Kafka down): it is retried with no limit until it comes back. Sending those messages to the DLQ would leave valid transactions `pending` forever.

**The client retries a request.** If the client sends an idempotency key, a repeated request returns the original transaction instead of creating another one. If the same key arrives with different data, the answer is an explicit conflict. Verified with 2,500 simultaneous requests (500 keys repeated 5 times): exactly 500 transactions.

**Redis down.** Queries are transparently served from the database, in 9–30 ms. The service stays available.

**Scaling or deploying under traffic.** When shutting down, an instance first reports that it is no longer ready, the load balancer stops sending it requests, and only then does it finish its pending work and close. Verified: removing an instance under full load did not make a single request fail. Database migrations run only once, before the instances start.

**A consumer that silently stops working.** If the connection to Kafka breaks beyond recovery, the service creates a new connection and resumes consuming, instead of looking healthy while processing nothing.

**Abuse or unexpected errors in the API.**
- Queries have a maximum size.
- Internal errors are fully recorded in the log, but the client only gets a generic message, with no infrastructure details.
- Exploring the API schema is turned off by default.

---

## 4. Future improvements

- **Access security:**
  - client authentication;
  - checking that the debit account belongs to whoever is operating;
  - each user can only query their own transactions;
  - idempotency keys per client and with an expiration.
- **Observability:**
  - metrics and alerts on pending events in Kafka, unpublished events and messages in the DLQ;
  - distributed tracing to follow a transaction end to end across both services.
- **DLQ reprocessing:** a tool to put the messages back once the cause is fixed, using the diagnostic information that is already stored.
- **Deployment at scale:**
  - Kubernetes with API autoscaling by CPU and consumer autoscaling by pending events;
  - more partitions from the start;
  - a connection pooler and read replicas for PostgreSQL;
  - partitioning the transactions table by date, with a retention policy.
- **Change data capture (CDC) publishing:** reading the events directly from PostgreSQL's change log instead of storing them in a table and deleting them.
- **Event versioning:** identifying each event's type and version, so the contract can evolve without breaking the consumers.
- **Secure infrastructure:**
  - encrypted connections on every hop;
  - secrets in a secrets manager;
  - one database user per service with the minimum permissions;
  - Kafka permissions so that only the anti-fraud service can publish decisions;
  - a request limit per client.

  The local environment uses development credentials and does not persist Kafka's data: it is best to always shut it down with `docker compose down -v`.
- **CI/CD:** a pipeline that runs every level of tests on each change.

---

I really enjoyed building this challenge. Thanks for the opportunity! 🚀
