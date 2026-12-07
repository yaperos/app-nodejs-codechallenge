# Reto Yape: transacciones con validación antifraude

Solución al code challenge de Yape. Son dos microservicios en NestJS que se comunican por Kafka: uno registra transacciones y otro decide si son fraude o no. El enunciado original está al final de este documento.

## Índice

1. [Resumen](#1-resumen)
2. [Cómo funciona](#2-cómo-funciona)
3. [Base de datos](#3-base-de-datos)
4. [Requisitos](#4-requisitos)
5. [Cómo levantar el proyecto](#5-cómo-levantar-el-proyecto)
6. [Cómo probarlo](#6-cómo-probarlo)
7. [API](#7-api)
8. [Eventos de Kafka](#8-eventos-de-kafka)
9. [Variables de entorno](#9-variables-de-entorno)
10. [Tests](#10-tests)
11. [Estructura del código](#11-estructura-del-código)
12. [Decisiones de diseño](#12-decisiones-de-diseño)
13. [Alto volumen de lecturas y escrituras](#13-alto-volumen-de-lecturas-y-escrituras)
14. [Pendientes y mejoras](#14-pendientes-y-mejoras)
15. [Enunciado original](#15-enunciado-original)

---

## 1. Resumen

Cuando alguien crea una transacción, esta se guarda como **pendiente** y se manda a revisar a un servicio antifraude. Ese servicio responde con **aprobada** o **rechazada**, y la transacción se actualiza con ese resultado. Por ahora la regla es simple: si el monto es mayor a 1000, se rechaza.

Todo esto pasa en segundo plano. Quien crea la transacción recibe la respuesta al instante (con estado `pending`) y, si la consulta uno o dos segundos después, ya ve el estado final.

Lo que se construyó:

- **transaction-service**: API REST para crear y consultar transacciones. Guarda los datos en PostgreSQL y usa Redis como caché de lectura.
- **anti-fraud-service**: escucha las transacciones nuevas, aplica las reglas y publica el resultado. No tiene base de datos.
- **Kafka** como canal entre los dos, con reintentos y una cola de mensajes fallidos (DLT) para que un mensaje malo no detenga el resto.
- Todo corre con un solo `docker compose up`.

Stack: Node 26, NestJS 12, TypeORM, PostgreSQL 14, Kafka (kafkajs), Redis 8, Jest, Docker.

## 2. Cómo funciona

```mermaid
flowchart LR
    Cliente((Cliente)) -- "POST / GET" --> TX[transaction-service]
    TX -- "guarda / lee" --> DB[(PostgreSQL)]
    TX -- "caché de lectura" --> R[(Redis)]
    TX -- "transaction.created" --> K{{Kafka}}
    K -- "transaction.created" --> AF[anti-fraud-service]
    AF -- "transaction.validated" --> K
    K -- "transaction.validated" --> TX
```

Paso a paso:

```mermaid
sequenceDiagram
    autonumber
    actor C as Cliente
    participant TX as transaction-service
    participant DB as PostgreSQL
    participant K as Kafka
    participant AF as anti-fraud-service

    C->>TX: POST /api/v1/transactions
    TX->>DB: INSERT (estado pending)
    TX->>K: transaction.created
    TX-->>C: 201 Created (pending)
    K->>AF: transaction.created
    AF->>AF: ¿value > 1000?
    AF->>K: transaction.validated (approved / rejected)
    K->>TX: transaction.validated
    TX->>DB: UPDATE estado + fila en el historial
    C->>TX: GET /api/v1/transactions/{id}
    TX-->>C: 200 OK (approved / rejected)
```

Algunos detalles que vale la pena saber:

- Una transacción solo cambia de estado una vez: de `pending` a `approved` o a `rejected`. Si llega un segundo resultado para la misma transacción, se ignora.
- Si Kafka entrega el mismo mensaje dos veces (puede pasar), el segundo no tiene efecto. Cada evento tiene un `eventId` y la base de datos no deja registrar el mismo dos veces.
- El límite de 1000 se puede cambiar con la variable `ANTI_FRAUD_MAX_VALUE`. Un monto de exactamente 1000 se aprueba.

## 3. Base de datos

El script completo está en [scripts/database.sql](scripts/database.sql). Crea las tablas, los índices, un trigger para `updated_at` y los datos de los catálogos. Se puede ejecutar varias veces sin romper nada.

```mermaid
erDiagram
    transaction_types ||--o{ transactions : "tipo"
    transaction_statuses ||--o{ transactions : "estado actual"
    transactions ||--o{ transaction_status_history : "cambios de estado"
    transaction_statuses ||--o{ transaction_status_history : "estado anterior"
    transaction_statuses ||--o{ transaction_status_history : "estado nuevo"

    transaction_types {
        smallint id PK
        varchar name UK "IMMEDIATE, DEFERRED"
        timestamptz created_at
    }

    transaction_statuses {
        smallint id PK
        varchar name UK "pending, approved, rejected"
        timestamptz created_at
    }

    transactions {
        bigint id PK "interno, no sale en la API"
        uuid transaction_external_id UK "id público (UUID v7)"
        uuid account_external_id_debit
        uuid account_external_id_credit "distinta a la de débito"
        smallint transaction_type_id FK
        smallint transaction_status_id FK "1 = pending al crear"
        numeric value "numeric(14,2), mayor a 0"
        timestamptz created_at
        timestamptz updated_at
    }

    transaction_status_history {
        bigint id PK
        bigint transaction_id FK
        smallint from_status_id FK
        smallint to_status_id FK
        varchar reason "motivo del rechazo"
        uuid source_event_id UK "evita aplicar dos veces el mismo evento"
        timestamptz changed_at
    }
```

Datos iniciales de los catálogos:

| Tabla | id | name |
|---|---|---|
| `transaction_types` | 1 | `IMMEDIATE` |
| `transaction_types` | 2 | `DEFERRED` |
| `transaction_statuses` | 1 | `pending` |
| `transaction_statuses` | 2 | `approved` |
| `transaction_statuses` | 3 | `rejected` |

El `tranferTypeId` que se manda al crear una transacción es el `id` de `transaction_types`.

**¿Cuándo se ejecuta el script?** Con Docker no hay que hacer nada: Postgres lo ejecuta solo la primera vez que se crea el volumen. Si el volumen ya existía (por ejemplo, de una prueba anterior), se puede aplicar a mano:

```bash
pnpm db:schema
```

Eso es lo mismo que:

```bash
docker compose exec -T postgres psql -U postgres -d transactions_db -v ON_ERROR_STOP=1 -f /docker-entrypoint-initdb.d/01-database.sql
```

Si se quiere usar otro Postgres (no el de Docker), basta con correr el archivo con `psql`:

```bash
psql -h <host> -U <usuario> -d transactions_db -f scripts/database.sql
```

Una consulta útil para ver cómo van las transacciones:

```sql
SELECT t.transaction_external_id, tt.name AS tipo, ts.name AS estado, t.value, t.created_at
FROM transactions t
JOIN transaction_types tt ON tt.id = t.transaction_type_id
JOIN transaction_statuses ts ON ts.id = t.transaction_status_id
ORDER BY t.id DESC
LIMIT 20;
```

Para correrla dentro del contenedor:

```bash
docker compose exec postgres psql -U postgres -d transactions_db
```

## 4. Requisitos

| Para | Necesitas |
|---|---|
| Levantar todo con Docker | Docker con Docker Compose v2. Nada más. |
| Desarrollar o correr los tests | Node **26.14.0** (está en `.nvmrc`), pnpm **12.26.0** y Docker para la infraestructura |

Puertos que se usan: `3000` (transaction-service), `3001` (anti-fraud-service), `5432` (Postgres), `9092` (Kafka), `6379` (Redis) y `8080` (Kafka UI, opcional). Si alguno está ocupado en tu máquina, libéralo antes de empezar.

## 5. Cómo levantar el proyecto

Hay dos formas. Usa **una sola** a la vez, porque las dos ocupan los mismos puertos.

### Opción A: todo con Docker (la más rápida)

```bash
git clone <url-del-repo>
cd app-nodejs-codechallenge
docker compose up --build -d
```

La primera vez tarda unos minutos porque construye las imágenes. Compose arranca las cosas en orden: Postgres, Zookeeper, Kafka, crea los topics, Redis y al final los dos servicios.

Para saber si ya está listo:

```bash
docker compose ps --all
```

Los dos servicios tienen que aparecer como `healthy` y `kafka-init` como `Exited (0)` (ese contenedor solo crea los topics y termina, es normal). También se puede revisar directo:

```bash
curl http://localhost:3000/health
curl http://localhost:3001/health
```

Para ver los logs mientras pruebas:

```bash
docker compose logs -f transaction-service anti-fraud-service
```

Para apagar todo y borrar los datos:

```bash
docker compose --profile tools down -v
```

### Opción B: infraestructura en Docker y servicios en local

Sirve para desarrollar, porque los servicios se recargan solos al cambiar el código.

1. Instala pnpm si no lo tienes:

   ```bash
   npm install -g pnpm@12.26.0
   ```

2. Instala las dependencias:

   ```bash
   pnpm install
   ```

3. Crea tu archivo `.env` a partir del ejemplo (los valores por defecto ya funcionan):

   ```bash
   cp .env.example .env
   ```

4. Levanta Postgres, Kafka y Redis, y crea los topics:

   ```bash
   pnpm infra:up
   ```

5. En una terminal, el servicio de transacciones:

   ```bash
   pnpm start:transaction
   ```

6. En otra terminal, el antifraude:

   ```bash
   pnpm start:anti-fraud
   ```

Cuando veas `Listening on port 3000` y `Listening on port 3001` en los logs, ya está.

Si prefieres correr la versión compilada (sin recarga automática):

```bash
pnpm build
pnpm start:transaction:prod
pnpm start:anti-fraud:prod
```

Para apagar la infraestructura: `pnpm infra:down` (también borra los datos).

### Kafka UI (opcional)

Si quieres ver los topics y los mensajes en una interfaz web:

```bash
docker compose --profile tools up -d kafka-ui
```

Luego entra a http://localhost:8080. Con la opción B también puedes usar `pnpm infra:up:tools`, que levanta la infraestructura y Kafka UI juntos.

### Scripts disponibles

| Script | Qué hace |
|---|---|
| `pnpm infra:up` | Levanta Postgres, Kafka y Redis y crea los topics |
| `pnpm infra:up:tools` | Lo mismo, más Kafka UI |
| `pnpm infra:down` | Apaga todo y borra los volúmenes |
| `pnpm infra:ps` | Estado de los contenedores |
| `pnpm db:schema` | Vuelve a aplicar `scripts/database.sql` en el Postgres de Docker |
| `pnpm start:transaction` / `pnpm start:anti-fraud` | Servicios en modo desarrollo (con recarga) |
| `pnpm build` | Compila los dos servicios en `dist/` |
| `pnpm start:transaction:prod` / `pnpm start:anti-fraud:prod` | Corre lo compilado |
| `pnpm test` | Tests unitarios |
| `pnpm test:e2e` | Tests e2e de la API (no necesitan Docker) |
| `pnpm test:e2e:flow` | Prueba el flujo completo contra el sistema levantado |
| `pnpm test:cov` | Tests unitarios con reporte de cobertura |
| `pnpm lint` / `pnpm format:check` / `pnpm typecheck` | Calidad del código |
| `pnpm audit` | Revisa vulnerabilidades altas en las dependencias |

## 6. Cómo probarlo

Con el sistema levantado (cualquiera de las dos opciones), lo más cómodo es Swagger: **http://localhost:3000/docs**. Ahí están los dos endpoints con ejemplos y se pueden probar desde el navegador.

Si prefieres la terminal:

**1. Crear una transacción**

```bash
curl -i -X POST http://localhost:3000/api/v1/transactions \
  -H "Content-Type: application/json" \
  -d '{
    "accountExternalIdDebit": "3f2b8c1a-6d4e-4f7a-9b0c-1d2e3f4a5b6c",
    "accountExternalIdCredit": "9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d",
    "tranferTypeId": 1,
    "value": 120
  }'
```

Responde `201` con la transacción en `pending`. Copia el `transactionExternalId`.

**2. Consultarla**

```bash
curl http://localhost:3000/api/v1/transactions/<transactionExternalId>
```

Después de uno o dos segundos el estado ya debería ser `approved`.

**3. Probar un rechazo:** repite el paso 1 con `"value": 1500`. Al consultarla saldrá `rejected`.

> En Windows con PowerShell usa `curl.exe` en lugar de `curl`, o mejor prueba desde Swagger para no pelear con las comillas del JSON.

Casos para revisar:

| Qué se manda | Resultado esperado |
|---|---|
| `value: 120` | `201` y luego `approved` |
| `value: 1000` | `approved` (el límite es *mayor a* 1000) |
| `value: 1000.01` o `1500` | `rejected` |
| `tranferTypeId: 2` | `approved` con `transactionType.name = "DEFERRED"` |
| `tranferTypeId: 3` | `400`, ese tipo no existe |
| `value: 0`, negativo, sin `value` o con más de 2 decimales | `400` |
| Una cuenta que no es UUID, o la misma cuenta en débito y crédito | `400` |
| Un campo que no está en el contrato | `400` |
| `GET` con un UUID que no existe | `404` |
| `GET` con algo que no es UUID | `400` |

Para correr el flujo completo de forma automática (crea transacciones y espera el estado final):

```bash
pnpm test:e2e:flow
```

## 7. API

Base: `http://localhost:3000/api/v1`. La documentación OpenAPI está en `/docs`.

| Método | Ruta | Descripción |
|---|---|---|
| `POST` | `/api/v1/transactions` | Crea una transacción |
| `GET` | `/api/v1/transactions/{transactionExternalId}` | Devuelve una transacción con su estado actual |
| `GET` | `/health` | Estado del servicio, la base de datos y Kafka |

El anti-fraud-service no expone API; solo tiene `GET /health` en el puerto 3001.

### Crear

Request (el nombre `tranferTypeId`, sin la "s", se dejó tal cual está en el enunciado):

```json
{
  "accountExternalIdDebit": "3f2b8c1a-6d4e-4f7a-9b0c-1d2e3f4a5b6c",
  "accountExternalIdCredit": "9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d",
  "tranferTypeId": 1,
  "value": 120
}
```

Respuesta `201`, con el header `Location` apuntando a la transacción nueva:

```json
{
  "transactionExternalId": "01a2494a-93e9-7837-a0be-977f7a750646",
  "transactionType": { "name": "IMMEDIATE" },
  "transactionStatus": { "name": "pending" },
  "value": 120,
  "createdAt": "2026-12-05T15:04:05.123Z"
}
```

### Consultar

Respuesta `200` con la misma forma que pide el enunciado. `transactionStatus.name` es `pending`, `approved` o `rejected`. Las fechas van en ISO-8601 (UTC).

### Errores

Todos los errores tienen la misma forma. `message` siempre es una lista, así una validación con varios problemas los devuelve todos juntos:

```json
{
  "statusCode": 400,
  "error": "Bad Request",
  "message": ["value must be a positive number"],
  "path": "/api/v1/transactions",
  "timestamp": "2026-12-05T15:04:05.123Z"
}
```

Si ocurre algo inesperado se responde un `500` genérico y el detalle solo queda en los logs.

## 8. Eventos de Kafka

| Topic | Lo publica | Lo consume | Particiones |
|---|---|---|---|
| `transaction.created` | transaction-service | anti-fraud-service | 3 |
| `transaction.validated` | anti-fraud-service | transaction-service | 3 |
| `transaction.created.dlt` | anti-fraud-service | nadie (para revisar a mano) | 1 |
| `transaction.validated.dlt` | transaction-service | nadie (para revisar a mano) | 1 |

Los topics los crea el contenedor `kafka-init`; la creación automática de Kafka está apagada para que un error de tipeo no invente un topic nuevo.

La key de cada mensaje es el `transactionExternalId`. Así los eventos de una misma transacción siempre caen en la misma partición y se procesan en orden.

`transaction.created`:

```json
{
  "eventId": "01a2494a-9400-7c3e-8a1b-2f3c4d5e6f70",
  "occurredAt": "2026-12-05T15:04:05.130Z",
  "transactionExternalId": "01a2494a-93e9-7837-a0be-977f7a750646",
  "value": 120
}
```

`transaction.validated` (`reason` solo viene cuando se rechaza):

```json
{
  "eventId": "01a2494a-9a10-7d2e-9b3c-4d5e6f708192",
  "occurredAt": "2026-12-05T15:04:05.210Z",
  "transactionExternalId": "01a2494a-93e9-7837-a0be-977f7a750646",
  "status": "rejected",
  "reason": "value exceeds limit of 1000"
}
```

**Cuando un mensaje falla:**

- Si el mensaje está mal formado, va directo al DLT. No tiene sentido reintentarlo.
- Si el error es temporal (por ejemplo, la base de datos no responde), se reintenta 3 veces esperando 1, 2 y 4 segundos. Si sigue fallando, va al DLT.
- En los dos casos el consumer sigue con el siguiente mensaje. Un mensaje roto no bloquea la cola.

## 9. Variables de entorno

Están todas en [.env.example](.env.example). Con Docker no hace falta tocarlas: el `docker-compose.yml` ya define las suyas.

| Variable | Por defecto | Para qué sirve |
|---|---|---|
| `NODE_ENV` | `development` | Entorno |
| `LOG_LEVEL` | `log` | `verbose`, `debug`, `log`, `warn`, `error` o `fatal`. Con `debug` se ven los aciertos de la caché |
| `TRANSACTION_SERVICE_PORT` | `3000` | Puerto del transaction-service |
| `DB_HOST` / `DB_PORT` | `localhost` / `5432` | Postgres |
| `DB_USERNAME` / `DB_PASSWORD` / `DB_NAME` | `postgres` / `postgres` / `transactions_db` | Credenciales y base |
| `DB_POOL_MAX` | `20` | Conexiones por instancia. Instancias × este valor debe quedar debajo del `max_connections` de Postgres (100) |
| `DB_POOL_CONNECTION_TIMEOUT_MS` | `5000` | Cuánto espera una consulta por una conexión libre antes de fallar |
| `KAFKA_CLIENT_ID_TRANSACTION` | `transaction-service` | Nombre del cliente en Kafka |
| `REDIS_HOST` / `REDIS_PORT` | `localhost` / `6379` | Redis para la caché |
| `CACHE_TTL_PENDING_SECONDS` | `5` | Cuánto dura en caché una transacción `pending` |
| `CACHE_TTL_FINAL_SECONDS` | `3600` | Cuánto dura una `approved` o `rejected` |
| `ANTI_FRAUD_SERVICE_PORT` | `3001` | Puerto del anti-fraud-service |
| `ANTI_FRAUD_MAX_VALUE` | `1000` | Monto máximo; por encima se rechaza |
| `KAFKA_CLIENT_ID_ANTI_FRAUD` | `anti-fraud-service` | Nombre del cliente en Kafka |
| `KAFKA_BROKERS` | `localhost:9092` | Brokers separados por coma. Dentro de Docker es `kafka:29092` |

Las variables se validan al arrancar. Si falta una o tiene un valor raro, el servicio no levanta y dice cuál es.

## 10. Tests

```bash
pnpm test           # unitarios
pnpm test:e2e       # API completa con repositorios en memoria
pnpm test:cov       # unitarios + cobertura
pnpm test:e2e:flow  # flujo real; requiere el sistema levantado
```

- **Unitarios:** cubren el dominio, los casos de uso, los adaptadores, la configuración y la librería compartida. Usan dobles en memoria, así que no necesitan base de datos ni Kafka.
- **e2e de la API:** levantan la app HTTP real (validaciones, filtros, códigos de respuesta) pero con repositorios en memoria. Tampoco necesitan Docker.
- **Flujo completo:** crea transacciones contra el sistema levantado y espera a que el antifraude las apruebe o rechace. Asume `ANTI_FRAUD_MAX_VALUE=1000`.
- **Cobertura:** el build falla si el dominio o la capa de aplicación bajan del 80 %.

## 11. Estructura del código

Es un monorepo de NestJS. Cada servicio sigue una arquitectura hexagonal: el dominio y los casos de uso no saben nada de Nest, TypeORM ni Kafka (hay una regla de ESLint que lo vigila).

```text
apps/
  transaction-service/
    src/transaction/
      domain/           entidad Transaction, estados, errores y puertos (interfaces)
      application/      casos de uso: crear, consultar, actualizar estado
      infrastructure/
        http/           controller, DTOs, manejo de errores
        persistence/    entidades y repositorios de TypeORM
        messaging/      productor y consumer de Kafka
        cache/          caché con Redis
    test/               unit, e2e y dobles de prueba
  anti-fraud-service/
    src/anti-fraud/
      domain/           reglas de fraude (hoy, monto máximo)
      application/      caso de uso: evaluar transacción
      infrastructure/   consumer y productor de Kafka
libs/
  contracts/            topics, eventos y estados compartidos entre los dos servicios
  common/               Kafka (opciones, reintentos, DLT), logger, health checks
scripts/
  database.sql          esquema de la base de datos y datos de los catálogos
```

## 12. Decisiones de diseño

- **Dos servicios separados.** El antifraude no comparte base de datos con transacciones; solo se hablan por Kafka. Se puede desplegar, escalar o cambiar sin tocar el otro.
- **Reglas de fraude como piezas sueltas.** Cada regla es una clase. Hoy solo existe la del monto máximo, pero agregar otra (por ejemplo, demasiadas transacciones de la misma cuenta) es sumar una clase nueva.
- **Id público distinto al interno.** La tabla usa un `bigint` como llave primaria, que es chico y rápido para los joins. Hacia afuera solo se muestra el UUID.
- **UUID v7 en lugar de v4.** Los v7 van ordenados por tiempo, así que las inserciones caen al final del índice en vez de repartirse por todo el árbol. Con muchas escrituras eso se nota.
- **Cambio de estado en una sola consulta.** El `UPDATE` solo aplica si la transacción sigue en `pending`. Junto con el `source_event_id` único del historial, esto evita aplicar dos veces el mismo resultado aunque Kafka repita mensajes.
- **Historial de estados.** Cada cambio queda registrado con el motivo y el evento que lo causó. Sirve para auditoría y para saber por qué se rechazó algo.
- **Montos con `numeric(14,2)`.** Nunca `float` para dinero. La API rechaza montos con más de dos decimales en lugar de redondearlos sin avisar.
- **El POST responde sin esperar al antifraude.** La respuesta es inmediata con `pending`. El cliente consulta después para ver el resultado.
- **Productor de Kafka idempotente** y con `acks=-1`, para no perder ni duplicar mensajes al publicar.
- **Imágenes Docker** en varias etapas, solo con las dependencias de producción, usuario sin privilegios y zona horaria `America/Lima`.

**Trade-off conocido:** la transacción se guarda y después se publica el evento. Si Kafka está caído justo en ese momento, el POST igual responde `201`, pero la transacción se queda en `pending` y el error queda en el log. La solución correcta es el patrón Outbox (ver la sección 14). Lo dejé fuera del alcance de esta entrega.

## 13. Alto volumen de lecturas y escrituras

El enunciado pregunta qué hacer si hay muchas lecturas y escrituras sobre los mismos datos al mismo tiempo. Esto es lo que ya está hecho y lo que haría después.

**Ya implementado:**

- **Caché de lecturas con Redis.** El `GET` busca primero en Redis y, si no está, va a la base y guarda el resultado. Una transacción `pending` se guarda solo 5 segundos porque va a cambiar pronto; una `approved` o `rejected` se guarda una hora porque ya no cambia. Cuando llega el resultado del antifraude se borra la copia en caché, así nadie ve un estado viejo.
- **Si Redis se cae, la API sigue funcionando.** Las lecturas van directo a la base. Cada comando a Redis tiene un timeout de 500 ms para que un Redis lento no frene las respuestas, y el log avisa una sola vez cuando falla y otra cuando vuelve.
- **Consumo en paralelo.** Los topics tienen 3 particiones y cada instancia procesa sus particiones en paralelo, manteniendo el orden dentro de cada una. Si se levantan más instancias, Kafka reparte las particiones entre ellas solo.
- **Servicios sin estado.** Los dos servicios se pueden replicar sin cambios. El HTTP escala detrás de un balanceador y los consumers se reparten el trabajo.
- **Pool de conexiones acotado.** El número de conexiones por instancia es configurable y una consulta no se queda esperando para siempre si el pool está lleno.
- **Tabla pensada para el `UPDATE` de estado.** La columna de estado no tiene índice y la tabla deja espacio libre en cada página (`fillfactor 90`). Así Postgres puede actualizar la fila en el mismo lugar sin tocar los índices (HOT update).

**Siguientes pasos si el volumen sigue creciendo:**

- **Réplicas de lectura de Postgres.** Los GET que no estén en caché irían a una réplica y las escrituras al primario. Hay que cuidar el retraso de replicación: si el GET llega justo después del POST, puede que la réplica todavía no tenga la fila, y en ese caso se lee del primario.
- **CQRS.** Un modelo de lectura separado (una tabla desnormalizada o directamente Redis) que se alimenta de los eventos `transaction.created` y `transaction.validated`. El GET actual ya es casi eso; solo hace un join con el tipo.
- **Particionar `transactions` por mes** según `created_at`. Los índices quedan más chicos y borrar datos viejos es un `DROP PARTITION`. El costo es que en Postgres el `UNIQUE` del id público tendría que incluir `created_at`.
- **PgBouncer** delante de Postgres cuando la suma de conexiones de todas las instancias se acerque al límite.
- **Más particiones en Kafka.** Son el techo del paralelismo: no sirve tener más consumidores que particiones.
- **Rate limiting** en el API Gateway, o en el servicio con el contador en Redis para que el límite sea el mismo en todas las instancias.

## 14. Pendientes y mejoras

- **Outbox.** Guardar el evento en una tabla dentro de la misma transacción de base de datos y que un proceso aparte lo publique en Kafka. Así ningún evento se pierde si Kafka está caído durante el POST.
- **Header `Idempotency-Key`** en el POST, para que un cliente que reintenta por un timeout no cree la misma transacción dos veces.
- **Observabilidad con Dynatrace.** Es la herramienta que uso en mi día a día. La idea es poder seguir una transacción desde el POST hasta que llega el resultado del antifraude, pasando por Postgres, Redis y Kafka. Encima de eso agregaría algunas métricas de negocio (transacciones creadas, aprobadas y rechazadas, mensajes enviados al DLT, aciertos de la caché) y alertas cuando suba la tasa de rechazos o el tiempo que una transacción pasa en `pending`.
- **Reproceso del DLT:** hoy los mensajes fallidos quedan guardados para revisarlos; faltaría una herramienta para volver a publicarlos.
- **GraphQL:** el enunciado lo menciona como opcional y no lo implementé. Se podría agregar sobre los mismos casos de uso sin tocar el dominio.

## 15. Enunciado original

<details>
<summary>Ver el enunciado del reto</summary>

### Problem

Every time a financial transaction is created it must be validated by our anti-fraud microservice and then the same service sends a message back to update the transaction status.
For now, we have only three transaction statuses:

1. pending
2. approved
3. rejected

Every transaction with a value greater than 1000 should be rejected.

```mermaid
  flowchart LR
    Transaction -- Save Transaction with pending Status --> transactionDatabase[(Database)]
    Transaction --Send transaction Created event--> Anti-Fraud
    Anti-Fraud -- Send transaction Status Approved event--> Transaction
    Anti-Fraud -- Send transaction Status Rejected event--> Transaction
    Transaction -- Update transaction Status event--> transactionDatabase[(Database)]
```

### Tech Stack

1. Node. You can use any framework you want (i.e. Nestjs with an ORM like TypeOrm or Prisma)
2. Any database
3. Kafka

We do provide a `Dockerfile` to help you get started with a dev environment.

You must have two resources:

1. Resource to create a transaction that must containt:

```json
{
  "accountExternalIdDebit": "Guid",
  "accountExternalIdCredit": "Guid",
  "tranferTypeId": 1,
  "value": 120
}
```

2. Resource to retrieve a transaction

```json
{
  "transactionExternalId": "Guid",
  "transactionType": {
    "name": ""
  },
  "transactionStatus": {
    "name": ""
  },
  "value": 120,
  "createdAt": "Date"
}
```

### Optional

You can use any approach to store transaction data but you should consider that we may deal with high volume scenarios where we have a huge amount of writes and reads for the same data at the same time. How would you tackle this requirement?

You can use Graphql;

### Send us your challenge

When you finish your challenge, after forking a repository, you **must** open a pull request to our repository. There are no limitations to the implementation, you can follow the programming paradigm, modularization, and style that you feel is the most appropriate solution.

If you have any questions, please let us know.

</details>
