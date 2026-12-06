import base from '../../jest.config.base.mjs';

export default {
  ...base,
  rootDir: 'src',
  testRegex: '.*\\.spec\\.ts$',
  // main.ts loads it in the application; decorators metadata needs it in tests too.
  setupFiles: ['reflect-metadata'],
};
