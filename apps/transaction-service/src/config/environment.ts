import { plainToInstance } from 'class-transformer';
import { IsInt, IsNotEmpty, IsString, Matches, Max, Min, validateSync } from 'class-validator';

const MIN_PORT = 1;
const MAX_PORT = 65_535;

export class EnvironmentVariables {
  @IsInt()
  @Min(MIN_PORT)
  @Max(MAX_PORT)
  PORT!: number;

  @Matches(/^postgres(ql)?:\/\/.+/, { message: 'DATABASE_URL must be a PostgreSQL connection URL' })
  DATABASE_URL!: string;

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

  @Matches(/^rediss?:\/\/.+/, { message: 'REDIS_URL must be a Redis connection URL' })
  REDIS_URL!: string;
}

/** Validates the environment at startup so the service fails fast on a missing variable. */
export function validate(config: Record<string, unknown>): EnvironmentVariables {
  const environment = plainToInstance(EnvironmentVariables, config, {
    enableImplicitConversion: true,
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
