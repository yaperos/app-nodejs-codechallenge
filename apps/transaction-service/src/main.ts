import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import type { MicroserviceOptions } from '@nestjs/microservices';
import { buildLogger, ignoreKafkajsNegativeTimeoutWarning } from '@app/common';
import { AppModule } from './app.module';
import type { TransactionServiceEnv } from './config/env.validation';
import { configureHttpApp, setupSwagger } from './http-app';
import { buildKafkaConsumerOptions } from './transaction/infrastructure/messaging/kafka.config';

const logger = new Logger('Bootstrap');

async function bootstrap(): Promise<void> {
  ignoreKafkajsNegativeTimeoutWarning();

  const app = await NestFactory.create(AppModule, { bufferLogs: true, abortOnError: false });
  const config = app.get<ConfigService<TransactionServiceEnv, true>>(ConfigService);
  app.useLogger(
    buildLogger('transaction-service', {
      NODE_ENV: config.get('NODE_ENV', { infer: true }),
      LOG_LEVEL: config.get('LOG_LEVEL', { infer: true }),
    }),
  );

  app.enableShutdownHooks();
  configureHttpApp(app);
  setupSwagger(app);

  app.connectMicroservice<MicroserviceOptions>(
    buildKafkaConsumerOptions({
      KAFKA_BROKERS: config.get('KAFKA_BROKERS', { infer: true }),
      KAFKA_CLIENT_ID_TRANSACTION: config.get('KAFKA_CLIENT_ID_TRANSACTION', { infer: true }),
    }),
  );
  await app.startAllMicroservices();

  const port = config.get('TRANSACTION_SERVICE_PORT', { infer: true });
  await app.listen(port);
  logger.log(`Listening on port ${port}`);
}

bootstrap().catch((error: unknown) => {
  Logger.flush();

  const reason = error instanceof Error ? error.message || error.name : String(error);
  logger.fatal(`Startup failed: ${reason}`);

  process.exit(1);
});
