import base from '../jest.config.base.mjs';

export default {
  ...base,
  rootDir: 'src',
  testRegex: '.*\\.e2e-spec\\.ts$',
  // The flows go through Kafka and are polled until they settle.
  testTimeout: 30_000,
};
