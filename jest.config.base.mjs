/**
 * Shared Jest configuration. The services are ES modules (NestJS 12 ships ESM only),
 * so Jest runs in ESM mode (`node --experimental-vm-modules`) and ts-jest emits ESM.
 */
export default {
  testEnvironment: 'node',
  extensionsToTreatAsEsm: ['.ts'],
  // Source files import siblings with the `.js` extension (Node ESM); Jest resolves the `.ts` file.
  moduleNameMapper: {
    '^(\\.{1,2}/.*)\\.js$': '$1',
  },
  transform: {
    '^.+\\.ts$': ['ts-jest', { useESM: true }],
  },
  clearMocks: true,
};
