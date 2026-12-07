// @ts-check
import eslint from '@eslint/js';
import { defineConfig } from 'eslint/config';
import eslintConfigPrettier from 'eslint-config-prettier/flat';
import globals from 'globals';
import tseslint from 'typescript-eslint';

const FRAMEWORK_IMPORTS = {
  group: ['@nestjs/*', 'typeorm', 'typeorm/*', 'kafkajs', 'pg', 'redis', 'ioredis'],
  message: 'Domain and application layers must not depend on frameworks or drivers.',
};

export default defineConfig(
  {
    ignores: ['dist/**', 'coverage/**', 'node_modules/**', 'eslint.config.mjs'],
  },
  eslint.configs.recommended,
  tseslint.configs.recommendedTypeChecked,
  {
    languageOptions: {
      globals: { ...globals.node, ...globals.jest },
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/no-misused-promises': 'error',
      '@typescript-eslint/explicit-function-return-type': [
        'error',
        { allowExpressions: true, allowTypedFunctionExpressions: true },
      ],
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
    },
  },
  // src cannot import from test
  {
    files: ['apps/*/src/**/*.ts', 'libs/*/src/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        { patterns: [{ group: ['**/test/**'], message: 'Source code must not import test code.' }] },
      ],
    },
  },
  // domain and application cannot depend on frameworks or infrastructure
  {
    files: ['apps/*/src/**/domain/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            FRAMEWORK_IMPORTS,
            {
              group: ['**/application/**', '**/infrastructure/**', '**/test/**'],
              message: 'The domain layer must not depend on outer layers or test code.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['apps/*/src/**/application/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            FRAMEWORK_IMPORTS,
            {
              group: ['**/infrastructure/**', '**/test/**'],
              message: 'The application layer only depends on the domain and its ports.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['apps/*/test/**/*.ts', 'libs/*/test/**/*.ts'],
    rules: {
      '@typescript-eslint/unbound-method': 'off',
      '@typescript-eslint/no-unsafe-assignment': 'off',
      '@typescript-eslint/no-unsafe-member-access': 'off',
    },
  },
  eslintConfigPrettier,
);
