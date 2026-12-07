import { type BeforeApplicationShutdown, Logger, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AntiFraudModule } from './anti-fraud/anti-fraud.module';
import { antiFraudServiceEnvSchema } from './config/env.validation';
import { HealthModule } from './health/health.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      envFilePath: ['.env'],
      validationSchema: antiFraudServiceEnvSchema,
    }),
    AntiFraudModule,
    HealthModule,
  ],
})
export class AppModule implements BeforeApplicationShutdown {
  private readonly logger = new Logger('Shutdown');

  beforeApplicationShutdown(signal?: string): void {
    this.logger.log(
      `${signal ?? 'Close'} received: finishing in-flight messages, then closing connections`,
    );
  }
}
