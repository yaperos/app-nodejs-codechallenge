import { plainToInstance, Transform, type TransformFnParams } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
  ValidateIf,
  validateSync,
} from 'class-validator';
import { LOG_LEVELS, type LogLevelName } from '../shared/json-logger.js';

const MIN_PORT = 1;
const MAX_PORT = 65_535;

export const KAFKA_SASL_MECHANISMS = ['plain', 'scram-sha-256', 'scram-sha-512'] as const;
export type KafkaSaslMechanism = (typeof KAFKA_SASL_MECHANISMS)[number];

/**
 * Reads a boolean from the raw environment string. Implicit conversion would turn any
 * non-empty string, including "false", into `true`. Anything other than "true"/"false" is
 * left as is so that @IsBoolean reports it.
 */
function toBoolean({ obj, key }: TransformFnParams): unknown {
  const raw: unknown = (obj as Record<string, unknown>)[key];
  if (raw === undefined || raw === '') {
    return undefined;
  }
  if (raw === true || raw === 'true') {
    return true;
  }
  if (raw === false || raw === 'false') {
    return false;
  }
  return raw;
}

export class EnvironmentVariables {
  @IsInt()
  @Min(MIN_PORT)
  @Max(MAX_PORT)
  PORT!: number;

  @Matches(/^postgres(ql)?:\/\/.+/, { message: 'DATABASE_URL must be a PostgreSQL connection URL' })
  DATABASE_URL!: string;

  /** Connections of this instance. Keep replicas × pool size under Postgres' max_connections. */
  @IsInt()
  @Min(1)
  DATABASE_POOL_SIZE: number = 10;

  /** Comma-separated list of brokers, e.g. `kafka:29092`. */
  @IsString()
  @IsNotEmpty()
  KAFKA_BROKERS!: string;

  @IsString()
  @IsNotEmpty()
  KAFKA_CLIENT_ID!: string;

  @IsString()
  @IsNotEmpty()
  KAFKA_GROUP_ID!: string;

  /** Partitions consumed in parallel by this instance (usually the topics' partition count). */
  @IsInt()
  @Min(1)
  KAFKA_PARTITIONS_CONCURRENCY: number = 3;

  /** Encrypted connection to Kafka (required by managed clusters). */
  @IsOptional()
  @Transform(toBoolean)
  @IsBoolean()
  KAFKA_SSL?: boolean;

  /** Kafka authentication; when set, username and password are required. */
  @IsOptional()
  @IsIn(KAFKA_SASL_MECHANISMS)
  KAFKA_SASL_MECHANISM?: KafkaSaslMechanism;

  @ValidateIf((environment: EnvironmentVariables) => environment.KAFKA_SASL_MECHANISM !== undefined)
  @IsString()
  @IsNotEmpty()
  KAFKA_SASL_USERNAME?: string;

  @ValidateIf((environment: EnvironmentVariables) => environment.KAFKA_SASL_MECHANISM !== undefined)
  @IsString()
  @IsNotEmpty()
  KAFKA_SASL_PASSWORD?: string;

  @Matches(/^rediss?:\/\/.+/, { message: 'REDIS_URL must be a Redis connection URL' })
  REDIS_URL!: string;

  /**
   * GraphQL introspection and the Apollo Sandbox page. Off unless enabled, so a deployment is
   * safe by default; docker-compose enables it to make the API easy to explore.
   */
  @Transform(toBoolean)
  @IsBoolean()
  GRAPHQL_PLAYGROUND_ENABLED: boolean = false;

  /** Minimum severity written to the logs: error, warn, info or debug. */
  @IsIn(LOG_LEVELS)
  LOG_LEVEL: LogLevelName = 'info';
}

/** Validates the environment at startup so the service fails fast on a missing variable. */
export function validate(config: Record<string, unknown>): EnvironmentVariables {
  const environment = plainToInstance(EnvironmentVariables, config, {
    enableImplicitConversion: true,
    exposeDefaultValues: true,
  });
  const errors = validateSync(environment, { skipMissingProperties: false });

  if (errors.length > 0) {
    const details = errors
      .map((error) => Object.values(error.constraints ?? {}).join(', '))
      .join('; ');
    throw new Error(`Invalid environment configuration: ${details}`);
  }

  return environment;
}
