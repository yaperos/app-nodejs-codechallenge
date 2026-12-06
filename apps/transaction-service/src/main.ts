import 'reflect-metadata';
import { ConsoleLogger, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import type { EnvironmentVariables } from './config/environment.js';
import { gracefulShutdown } from './graceful-shutdown.js';
import { ShutdownState } from './interfaces/http/health/shutdown-state.js';
import { errorMessage } from './shared/error-message.js';

const app = await NestFactory.create(AppModule, {
  logger: new ConsoleLogger({ json: true, colors: false }),
});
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

const port = app.get<ConfigService<EnvironmentVariables, true>>(ConfigService).get('PORT', {
  infer: true,
});
await app.listen(port);
new Logger('Bootstrap').log(`transaction-service listening on port ${port}`);
