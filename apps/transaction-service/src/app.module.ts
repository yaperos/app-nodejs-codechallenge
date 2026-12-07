import { type BeforeApplicationShutdown, Logger, Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { transactionServiceEnvSchema, type TransactionServiceEnv } from './config/env.validation';
import { HealthModule } from './health/health.module';
import { buildTypeOrmOptions } from './transaction/infrastructure/persistence/typeorm.config';
import { TransactionModule } from './transaction/transaction.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      envFilePath: ['.env'],
      validationSchema: transactionServiceEnvSchema,
    }),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<TransactionServiceEnv, true>) =>
        buildTypeOrmOptions({
          DB_HOST: config.get('DB_HOST', { infer: true }),
          DB_PORT: config.get('DB_PORT', { infer: true }),
          DB_USERNAME: config.get('DB_USERNAME', { infer: true }),
          DB_PASSWORD: config.get('DB_PASSWORD', { infer: true }),
          DB_NAME: config.get('DB_NAME', { infer: true }),
          DB_POOL_MAX: config.get('DB_POOL_MAX', { infer: true }),
          DB_POOL_CONNECTION_TIMEOUT_MS: config.get('DB_POOL_CONNECTION_TIMEOUT_MS', {
            infer: true,
          }),
        }),
    }),
    TransactionModule,
    HealthModule,
  ],
})
export class AppModule implements BeforeApplicationShutdown {
  private readonly logger = new Logger('Shutdown');

  beforeApplicationShutdown(signal?: string): void {
    this.logger.log(
      `${signal ?? 'Close'} received: finishing in-flight requests and messages, then closing connections`,
    );
  }
}
