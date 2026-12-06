import 'reflect-metadata';
import { ConsoleLogger, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import type { EnvironmentVariables } from './config/environment.js';

const app = await NestFactory.create(AppModule, {
  logger: new ConsoleLogger({ json: true, colors: false }),
});
app.enableShutdownHooks();

// No public API: the HTTP server only exposes /health inside the Docker network.
const port = app.get<ConfigService<EnvironmentVariables, true>>(ConfigService).get('PORT', {
  infer: true,
});
await app.listen(port);
new Logger('Bootstrap').log(`anti-fraud-service listening on port ${port}`);
