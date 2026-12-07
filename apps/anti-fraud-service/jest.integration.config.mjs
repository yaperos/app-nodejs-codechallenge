import base from '../../jest.config.base.mjs';

/**
 * Integration tests: each adapter against the real technology (Postgres, Kafka, Redis),
 * started with Testcontainers. They run inside Docker (see the `integration` profile in
 * docker-compose.yml), so only Docker is needed.
 */
export default {
  ...base,
  rootDir: 'src',
  testRegex: '.*\\.integration-spec\\.ts$',
  // Starting containers (Kafka in particular) takes a while.
  testTimeout: 180_000,
  setupFiles: ['reflect-metadata'],
};
