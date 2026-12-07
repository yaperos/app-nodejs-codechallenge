import type { DataSourceOptions } from 'typeorm';
import type { DatabaseEnv } from '../../../config/env.validation';
import { TRANSACTION_ENTITIES } from './entities';

export type PostgresConnectionOptions = Extract<DataSourceOptions, { type: 'postgres' }>;

// synchronize is off, the schema comes from scripts/database.sql.
// Pool: max connections per instance, and how long a query waits for a free connection
// before failing. Without that wait limit a full pool makes requests hang.
export function buildTypeOrmOptions(env: DatabaseEnv): PostgresConnectionOptions {
  return {
    type: 'postgres',
    host: env.DB_HOST,
    port: env.DB_PORT,
    username: env.DB_USERNAME,
    password: env.DB_PASSWORD,
    database: env.DB_NAME,
    applicationName: 'transaction-service',
    entities: TRANSACTION_ENTITIES,
    synchronize: false,
    extra: { max: env.DB_POOL_MAX, connectionTimeoutMillis: env.DB_POOL_CONNECTION_TIMEOUT_MS },
  };
}
