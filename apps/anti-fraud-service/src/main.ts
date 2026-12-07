import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import type { MicroserviceOptions } from '@nestjs/microservices';
import { buildLogger, ignoreKafkajsNegativeTimeoutWarning } from '@app/common';
import { buildKafkaConsumerOptions } from './anti-fraud/infrastructure/messaging/kafka.config';
import { AppModule } from './app.module';
import type { AntiFraudServiceEnv } from './config/env.validation';

const logger = new Logger('Bootstrap');

async function bootstrap(): Promise<void> {
  ignoreKafkajsNegativeTimeoutWarning();

  // abortOnError: false so startup errors reach the catch below.
  const app = await NestFactory.create(AppModule, { bufferLogs: true, abortOnError: false });
  const config = app.get<ConfigService<AntiFraudServiceEnv, true>>(ConfigService);
  app.useLogger(
    buildLogger('anti-fraud-service', {
      NODE_ENV: config.get('NODE_ENV', { infer: true }),
      LOG_LEVEL: config.get('LOG_LEVEL', { infer: true }),
    }),
  );

  app.enableShutdownHooks();

  // HTTP is only used for /health
  app.connectMicroservice<MicroserviceOptions>(
    buildKafkaConsumerOptions({
      KAFKA_BROKERS: config.get('KAFKA_BROKERS', { infer: true }),
      KAFKA_CLIENT_ID_ANTI_FRAUD: config.get('KAFKA_CLIENT_ID_ANTI_FRAUD', { infer: true }),
    }),
  );
  await app.startAllMicroservices();

  const port = config.get('ANTI_FRAUD_SERVICE_PORT', { infer: true });
  await app.listen(port);
  logger.log(`Listening on port ${port}`);
}

bootstrap().catch((error: unknown) => {
  Logger.flush();

  const reason = error instanceof Error ? error.message || error.name : String(error);
  logger.fatal(`Startup failed: ${reason}`);

  process.exit(1);
});
