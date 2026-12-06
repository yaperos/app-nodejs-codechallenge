import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import type { EnvironmentVariables } from './config/environment.js';
import { SERVICE_NAME } from './config/service.js';
import { gracefulShutdown } from './graceful-shutdown.js';
import { ShutdownState } from './interfaces/http/health/shutdown-state.js';
import { errorMessage } from './shared/error-message.js';
import { JsonLogger } from './shared/json-logger.js';

// Startup logs are buffered until the logger is configured from the validated environment.
const app = await NestFactory.create(AppModule, { bufferLogs: true });
const config = app.get<ConfigService<EnvironmentVariables, true>>(ConfigService);
app.useLogger(new JsonLogger(SERVICE_NAME, config.get('LOG_LEVEL', { infer: true })));
// Instead of enableShutdownHooks: the instance drains its traffic before closing.
const shutdown = gracefulShutdown(app, app.get(ShutdownState));
for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.once(signal, (received) => {
    shutdown(received).then(
      () => process.exit(0),
      (error: unknown) => {
        new Logger('Shutdown').error({ message: 'Shutdown failed', error: errorMessage(error) });
        process.exit(1);
      },
    );
  });
}

const port = config.get('PORT', { infer: true });
await app.listen(port);
new Logger('Bootstrap').log(`${SERVICE_NAME} listening on port ${port}`);
