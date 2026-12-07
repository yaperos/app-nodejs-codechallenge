import { type INestApplication, ValidationPipe } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { ApiExceptionFilter } from './transaction/infrastructure/http/api-exception.filter';

export const API_PREFIX = 'api/v1';

// Used by main.ts and the e2e tests so both have the same setup.
// The filter is added here and not as APP_FILTER so it doesn't catch Kafka errors.
export function configureHttpApp(app: INestApplication): void {
  app.setGlobalPrefix(API_PREFIX, { exclude: ['health'] });
  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
  );
  app.useGlobalFilters(new ApiExceptionFilter());
}

export function setupSwagger(app: INestApplication): void {
  const config = new DocumentBuilder()
    .setTitle('transaction-service')
    .setDescription(
      'Creates transactions and reports their status. A new transaction is pending ' +
        'until the anti-fraud check approves or rejects it, a few moments later.',
    )
    .setVersion('1.0')
    .build();
  SwaggerModule.setup('docs', app, () => SwaggerModule.createDocument(app, config));
}
